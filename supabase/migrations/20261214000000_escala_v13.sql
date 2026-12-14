-- Escala CFP v13 — banco Postgres (Supabase). Gerado a partir das migrations D1 0000–0003.
-- Tudo fica no schema "escala"; nenhuma tabela do schema public é criada nem alterada.
-- O servidor acessa o banco pela connection string (DATABASE_URL); a API REST não enxerga estas tabelas.

-- 1) Segurança contra reaplicar ou sobrescrever dados.
DO $$
BEGIN
  IF to_regclass('escala.change_context') IS NOT NULL THEN
    RAISE EXCEPTION 'A migração da versão 13 já foi aplicada neste banco.';
  END IF;
  -- Restos da primeira migração (versão 12): só são removidos se estiverem vazios.
  IF to_regclass('escala.people') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM escala.people) OR EXISTS (SELECT 1 FROM escala.assignments)
       OR EXISTS (SELECT 1 FROM escala.access) THEN
      RAISE EXCEPTION 'O schema escala já tem dados da versão anterior. Exporte-os antes de continuar.';
    END IF;
    DROP SCHEMA escala CASCADE;
  END IF;
END $$;

DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'escala\_%' LOOP
    EXECUTE format('DROP FUNCTION %s', f.sig);
  END LOOP;
END $$;

CREATE SCHEMA escala;
REVOKE ALL ON SCHEMA escala FROM PUBLIC;
SET search_path = escala, public;

-- 2) Tabelas
CREATE TABLE access (email text PRIMARY KEY, platoon text NOT NULL);
CREATE TABLE people (
  id text PRIMARY KEY, platoon text NOT NULL, num text NOT NULL, name text NOT NULL, alias text NOT NULL,
  cpf text NOT NULL UNIQUE, rg text NOT NULL, masked_cpf text,
  email text,
  active integer NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  access_enabled integer NOT NULL DEFAULT 1 CHECK (access_enabled IN (0,1)),
  role text CHECK (role IN ('viewer','scheduler','auditor')),
  scopes text NOT NULL DEFAULT '[]' CHECK (scopes IS JSON),
  version integer NOT NULL DEFAULT 0,
  UNIQUE (platoon, num));
CREATE UNIQUE INDEX people_functional_email ON people (lower(email)) WHERE email IS NOT NULL AND email <> '';
CREATE UNIQUE INDEX people_student_number ON people ((num::numeric)) WHERE num ~ '^[0-9]+$';
CREATE TABLE assignments (
  slot text PRIMARY KEY, person text NOT NULL REFERENCES people(id), day text NOT NULL,
  cancelled integer NOT NULL DEFAULT 0 CHECK (cancelled IN (0,1)), note text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 0);
CREATE TABLE duration (day text PRIMARY KEY, hours integer NOT NULL);
CREATE TABLE access_requests (
  email text PRIMARY KEY,
  created text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  status text NOT NULL DEFAULT 'pending');
CREATE TABLE slot_teams (slot text PRIMARY KEY, team text NOT NULL);
CREATE TABLE identity_links (
  person text PRIMARY KEY REFERENCES people(id), uid text NOT NULL UNIQUE, email text NOT NULL);
CREATE UNIQUE INDEX identity_links_email ON identity_links (lower(email));
CREATE TABLE legacy_binding (
  email text PRIMARY KEY, person text NOT NULL REFERENCES people(id), team text NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY);
CREATE UNIQUE INDEX legacy_binding_email ON legacy_binding (lower(email));
CREATE TABLE hours_history (
  id text PRIMARY KEY, person text NOT NULL REFERENCES people(id),
  day text NOT NULL CHECK (day IN ('2026-11-28','2026-11-29','2026-12-05','2026-12-06')),
  type text NOT NULL CHECK (type IN ('AA','ABTR')),
  active integer NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  UNIQUE (person, day, type));
CREATE TABLE changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  actor text NOT NULL, kind text NOT NULL, slot text, day text, board text, old_person text, new_person text,
  old_team text, new_team text, fields text, reason text, detail text);
CREATE INDEX changes_person_before ON changes (old_person, id);
CREATE INDEX changes_person_after ON changes (new_person, id);
CREATE INDEX changes_slot ON changes (slot, id);
CREATE TABLE change_context (
  id integer PRIMARY KEY CHECK (id = 1), actor text NOT NULL, role text NOT NULL, person text, team text,
  scopes text NOT NULL, slot text, base_team text, board text, unit text, day text, reason text NOT NULL);
CREATE TABLE write_checks (ok integer NOT NULL CHECK (ok = 1));
CREATE TABLE calendar_feeds (person text PRIMARY KEY REFERENCES people(id), token_hash text NOT NULL UNIQUE);
CREATE TABLE google_states (
  state_hash text PRIMARY KEY, person text NOT NULL UNIQUE REFERENCES people(id), uid text NOT NULL,
  verifier text NOT NULL, expires bigint NOT NULL);
CREATE TABLE google_links (
  person text PRIMARY KEY REFERENCES people(id), email text NOT NULL, secret text NOT NULL, calendar text,
  version integer NOT NULL DEFAULT 1, synced integer NOT NULL DEFAULT 0, lease text,
  until_ms bigint NOT NULL DEFAULT 0, error text NOT NULL DEFAULT '');

CREATE VIEW effective_profiles AS
SELECT p.id, p.email, p.platoon, p.active, p.access_enabled,
  COALESCE(p.role, CASE WHEN l.team IS NOT NULL THEN 'scheduler' ELSE 'viewer' END) AS profile,
  CASE WHEN p.role IS NOT NULL THEN p.scopes WHEN l.team IS NOT NULL THEN jsonb_build_array(l.team)::text ELSE '[]' END AS teams
FROM people p LEFT JOIN legacy_binding l ON l.seq = (SELECT MIN(b.seq) FROM legacy_binding b WHERE b.person = p.id);

-- 3) Regras de negócio (triggers)
CREATE OR REPLACE FUNCTION escala.t_registry_guard_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE (c.role='admin' OR (c.role='scheduler' AND (NEW.platoon IN (SELECT jsonb_array_elements_text(c.scopes::jsonb))))))) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  IF NEW.email IS NOT NULL AND (NEW.email<>lower(btrim(NEW.email)) OR length(NEW.email)<=14 OR right(NEW.email,14)<>'@cbm.pr.gov.br' OR position('@' in substr(NEW.email,1,length(NEW.email)-14))>0) THEN RAISE EXCEPTION 'INVALID_EMAIL'; END IF;
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin') OR (NEW.role IS NULL AND NEW.scopes='[]' AND NEW.access_enabled=1)) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_registry_track_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO legacy_binding(email,person,team) SELECT NEW.email,NEW.id,COALESCE((SELECT platoon FROM access WHERE lower(email)=lower(NEW.email)),'Echo') WHERE NEW.email IS NOT NULL AND (EXISTS(SELECT 1 FROM access WHERE lower(email)=lower(NEW.email))) AND NOT EXISTS(SELECT 1 FROM access_requests WHERE lower(email)=lower(NEW.email) AND status='denied') ON CONFLICT DO NOTHING;
  INSERT INTO changes(actor,kind,old_person,new_person,old_team,new_team,fields,reason) SELECT actor,'cadastro',NULL,NEW.id,NULL,NEW.platoon,'cadastro',reason FROM change_context;
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_registry_guard_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE (c.role='admin' OR (c.role='scheduler' AND (NEW.platoon IN (SELECT jsonb_array_elements_text(c.scopes::jsonb))))) AND (c.role='admin' OR (c.role='scheduler' AND (OLD.platoon IN (SELECT jsonb_array_elements_text(c.scopes::jsonb))))))) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  IF NEW.email IS NOT NULL AND (NEW.email<>lower(btrim(NEW.email)) OR length(NEW.email)<=14 OR right(NEW.email,14)<>'@cbm.pr.gov.br' OR position('@' in substr(NEW.email,1,length(NEW.email)-14))>0) THEN RAISE EXCEPTION 'INVALID_EMAIL'; END IF;
  IF NOT (OLD.id=NEW.id AND ((EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin')) OR (NEW.email IS NOT DISTINCT FROM OLD.email AND NEW.role IS NOT DISTINCT FROM OLD.role AND NEW.scopes=OLD.scopes AND NEW.access_enabled=OLD.access_enabled))) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_registry_track_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO legacy_binding(email,person,team) SELECT NEW.email,NEW.id,COALESCE((SELECT platoon FROM access WHERE lower(email)=lower(NEW.email)),'Echo') WHERE NEW.email IS NOT NULL AND (EXISTS(SELECT 1 FROM access WHERE lower(email)=lower(NEW.email))) AND NOT EXISTS(SELECT 1 FROM access_requests WHERE lower(email)=lower(NEW.email) AND status='denied') ON CONFLICT DO NOTHING;
  INSERT INTO changes(actor,kind,old_person,new_person,old_team,new_team,fields,reason) SELECT actor,'edição',OLD.id,NEW.id,OLD.platoon,NEW.platoon,btrim(CASE WHEN OLD.platoon IS DISTINCT FROM NEW.platoon THEN 'platoon,' ELSE '' END || CASE WHEN OLD.num IS DISTINCT FROM NEW.num THEN 'num,' ELSE '' END || CASE WHEN OLD.name IS DISTINCT FROM NEW.name THEN 'name,' ELSE '' END || CASE WHEN OLD.alias IS DISTINCT FROM NEW.alias THEN 'alias,' ELSE '' END || CASE WHEN OLD.cpf IS DISTINCT FROM NEW.cpf THEN 'cpf,' ELSE '' END || CASE WHEN OLD.masked_cpf IS DISTINCT FROM NEW.masked_cpf THEN 'masked_cpf,' ELSE '' END || CASE WHEN OLD.rg IS DISTINCT FROM NEW.rg THEN 'rg,' ELSE '' END || CASE WHEN OLD.email IS DISTINCT FROM NEW.email THEN 'email,' ELSE '' END || CASE WHEN OLD.active IS DISTINCT FROM NEW.active THEN 'active,' ELSE '' END || CASE WHEN OLD.access_enabled IS DISTINCT FROM NEW.access_enabled THEN 'access_enabled,' ELSE '' END || CASE WHEN OLD.role IS DISTINCT FROM NEW.role THEN 'role,' ELSE '' END || CASE WHEN OLD.scopes IS DISTINCT FROM NEW.scopes THEN 'scopes,' ELSE '' END,','),reason FROM change_context;
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_registry_no_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  RAISE EXCEPTION 'USE_INACTIVATION';
  RETURN OLD;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_registry_revoke() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT COALESCE((OLD.email IS DISTINCT FROM NEW.email OR NEW.active=0 OR NEW.access_enabled=0), false) THEN RETURN NULL; END IF;
  DELETE FROM identity_links WHERE person=NEW.id;
  DELETE FROM calendar_feeds WHERE person=NEW.id;
  DELETE FROM google_states WHERE person=NEW.id;
  DELETE FROM google_links WHERE person=NEW.id;
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_assignment_policy_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.slot=NEW.slot AND c.day=NEW.day AND EXISTS(SELECT 1 FROM people p WHERE p.id=NEW.person AND (NEW.cancelled=1 OR (p.active=1 AND (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)='' OR p.platoon=COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)) AND (c.board<>'GOST' OR p.platoon='Echo'))) AND (c.role='admin' OR (c.role='scheduler' AND (p.platoon IN (SELECT jsonb_array_elements_text(c.scopes::jsonb))) AND (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)=p.platoon OR (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)='' AND c.unit='Piên')) AND (c.board<>'GOST' OR (c.team='Echo' AND ('Echo' IN (SELECT jsonb_array_elements_text(c.scopes::jsonb)))))))))) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_assignment_history_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO changes(actor,kind,slot,day,board,old_person,new_person,old_team,new_team,reason,fields) SELECT c.actor,CASE WHEN NEW.cancelled=1 THEN 'cancelamento'  ELSE 'escalação' END, NEW.slot,NEW.day,c.board,NULL,CASE WHEN NEW.cancelled=0 THEN NEW.person END,(SELECT platoon FROM people WHERE id=NULL),(SELECT platoon FROM people WHERE id=CASE WHEN NEW.cancelled=0 THEN NEW.person END),c.reason,'escala' FROM change_context c;
  UPDATE google_links SET version=version+1 WHERE person IN (NULL,CASE WHEN NEW.cancelled=0 THEN NEW.person END);
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_assignment_policy_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.slot=NEW.slot AND c.day=NEW.day AND EXISTS(SELECT 1 FROM people p WHERE p.id=NEW.person AND (NEW.cancelled=1 OR (p.active=1 AND (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)='' OR p.platoon=COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)) AND (c.board<>'GOST' OR p.platoon='Echo'))) AND (c.role='admin' OR (c.role='scheduler' AND (p.platoon IN (SELECT jsonb_array_elements_text(c.scopes::jsonb))) AND (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)=p.platoon OR (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)='' AND c.unit='Piên')) AND (c.board<>'GOST' OR (c.team='Echo' AND ('Echo' IN (SELECT jsonb_array_elements_text(c.scopes::jsonb)))))))) AND (OLD.cancelled=1 OR c.role='admin' OR EXISTS(SELECT 1 FROM people p WHERE p.id=OLD.person AND (p.platoon IN (SELECT jsonb_array_elements_text(c.scopes::jsonb))))))) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_assignment_history_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO changes(actor,kind,slot,day,board,old_person,new_person,old_team,new_team,reason,fields) SELECT c.actor,CASE WHEN NEW.cancelled=1 THEN 'cancelamento' WHEN OLD.cancelled=0 AND OLD.person<>NEW.person THEN 'substituição' WHEN OLD.cancelled=0 THEN 'alteração' ELSE 'escalação' END, NEW.slot,NEW.day,c.board,CASE WHEN OLD.cancelled=0 THEN OLD.person END,CASE WHEN NEW.cancelled=0 THEN NEW.person END,(SELECT platoon FROM people WHERE id=CASE WHEN OLD.cancelled=0 THEN OLD.person END),(SELECT platoon FROM people WHERE id=CASE WHEN NEW.cancelled=0 THEN NEW.person END),c.reason,'escala' FROM change_context c;
  UPDATE google_links SET version=version+1 WHERE person IN (CASE WHEN OLD.cancelled=0 THEN OLD.person END,CASE WHEN NEW.cancelled=0 THEN NEW.person END);
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_assignment_no_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  RAISE EXCEPTION 'USE_CANCELLATION';
  RETURN OLD;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_slot_policy_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin' AND c.slot=NEW.slot)) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_slot_history_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO changes(actor,kind,slot,day,board,old_person,new_person,old_team,new_team,reason,fields) SELECT actor,'designação',NEW.slot,change_context.day,board,a.person,a.person,base_team,NEW.team,reason,'pelotão da vaga' FROM change_context LEFT JOIN (SELECT person FROM assignments WHERE slot=NEW.slot AND cancelled=0) a ON true;
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_hours_policy_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE EXISTS(SELECT 1 FROM people p WHERE p.id=NEW.person AND (c.role='admin' OR (c.role='scheduler' AND (p.platoon IN (SELECT jsonb_array_elements_text(c.scopes::jsonb))))) AND (NEW.active=0 OR p.active=1)))) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_hours_audit_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO changes(actor,kind,day,board,old_person,new_person,old_team,new_team,reason,fields,detail) SELECT c.actor,CASE WHEN NEW.active=0 THEN 'histórico cancelado' ELSE 'horas históricas' END,NEW.day,'Histórico',NULL,NEW.person,p.platoon,p.platoon,c.reason,'horas',NEW.type FROM change_context c JOIN people p ON p.id=NEW.person;
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_duration_guard_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin')) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_duration_track_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO changes(actor,kind,day,board,reason,fields,detail) SELECT actor,'carga horária',NEW.day,'Operacional',reason,'horas',COALESCE(base_team,'')||' → '||NEW.hours FROM change_context;
  UPDATE google_links SET version=version+1 WHERE person IN (SELECT person FROM assignments WHERE day=NEW.day AND cancelled=0);
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_slot_policy_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin' AND c.slot=NEW.slot)) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_slot_history_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO changes(actor,kind,slot,day,board,old_person,new_person,old_team,new_team,reason,fields) SELECT actor,'designação',NEW.slot,change_context.day,board,a.person,a.person,OLD.team,NEW.team,reason,'pelotão da vaga' FROM change_context LEFT JOIN (SELECT person FROM assignments WHERE slot=NEW.slot AND cancelled=0) a ON true;
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_hours_policy_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE EXISTS(SELECT 1 FROM people p WHERE p.id=NEW.person AND (c.role='admin' OR (c.role='scheduler' AND (p.platoon IN (SELECT jsonb_array_elements_text(c.scopes::jsonb))))) AND (NEW.active=0 OR p.active=1)))) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_hours_audit_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO changes(actor,kind,day,board,old_person,new_person,old_team,new_team,reason,fields,detail) SELECT c.actor,CASE WHEN NEW.active=0 THEN 'histórico cancelado' ELSE 'horas históricas' END,NEW.day,'Histórico',OLD.person,NEW.person,p.platoon,p.platoon,c.reason,'horas',NEW.type FROM change_context c JOIN people p ON p.id=NEW.person;
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_duration_guard_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin')) THEN RAISE EXCEPTION 'SCOPE_DENIED'; END IF;
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_duration_track_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  INSERT INTO changes(actor,kind,day,board,reason,fields,detail) SELECT actor,'carga horária',NEW.day,'Operacional',reason,'horas',OLD.hours||' → '||NEW.hours FROM change_context;
  UPDATE google_links SET version=version+1 WHERE person IN (SELECT person FROM assignments WHERE day=NEW.day AND cancelled=0);
  RETURN NULL;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_history_no_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  RAISE EXCEPTION 'USE_CANCELLATION';
  RETURN OLD;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_audit_locked_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_HISTORY';
  RETURN OLD;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_audit_locked_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  RAISE EXCEPTION 'IMMUTABLE_HISTORY';
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_active_compatible_team_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT COALESCE((NEW.team<>'' AND EXISTS(SELECT 1 FROM assignments a JOIN people p ON p.id=a.person WHERE a.slot=NEW.slot AND a.cancelled=0 AND p.platoon<>NEW.team)), false) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'INCOMPATIBLE_TEAM';
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_active_compatible_team_update() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT COALESCE((NEW.team<>'' AND EXISTS(SELECT 1 FROM assignments a JOIN people p ON p.id=a.person WHERE a.slot=NEW.slot AND a.cancelled=0 AND p.platoon<>NEW.team)), false) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'INCOMPATIBLE_TEAM';
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_hours_keys_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT COALESCE((NEW.person<>OLD.person OR NEW.day<>OLD.day OR NEW.type<>OLD.type OR NEW.id<>OLD.id), false) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'IMMUTABLE_HISTORY';
  RETURN NEW;
END $f$;

CREATE OR REPLACE FUNCTION escala.t_registry_calendar_team() RETURNS trigger LANGUAGE plpgsql SET search_path = escala, pg_temp AS $f$
BEGIN
  IF NOT COALESCE((OLD.platoon<>NEW.platoon), false) THEN RETURN NULL; END IF;
  UPDATE google_links SET version=version+1 WHERE person=NEW.id;
  RETURN NULL;
END $f$;

CREATE TRIGGER registry_guard_insert BEFORE INSERT ON escala.people FOR EACH ROW
  EXECUTE FUNCTION escala.t_registry_guard_insert();

CREATE TRIGGER registry_track_insert AFTER INSERT ON escala.people FOR EACH ROW
  EXECUTE FUNCTION escala.t_registry_track_insert();

CREATE TRIGGER registry_guard_update BEFORE UPDATE ON escala.people FOR EACH ROW
  EXECUTE FUNCTION escala.t_registry_guard_update();

CREATE TRIGGER registry_track_update AFTER UPDATE ON escala.people FOR EACH ROW
  EXECUTE FUNCTION escala.t_registry_track_update();

CREATE TRIGGER registry_no_delete BEFORE DELETE ON escala.people FOR EACH ROW
  EXECUTE FUNCTION escala.t_registry_no_delete();

CREATE TRIGGER registry_revoke AFTER UPDATE OF email,active,access_enabled ON escala.people FOR EACH ROW
  EXECUTE FUNCTION escala.t_registry_revoke();

CREATE TRIGGER assignment_policy_insert BEFORE INSERT ON escala.assignments FOR EACH ROW
  EXECUTE FUNCTION escala.t_assignment_policy_insert();

CREATE TRIGGER assignment_history_insert AFTER INSERT ON escala.assignments FOR EACH ROW
  EXECUTE FUNCTION escala.t_assignment_history_insert();

CREATE TRIGGER assignment_policy_update BEFORE UPDATE ON escala.assignments FOR EACH ROW
  EXECUTE FUNCTION escala.t_assignment_policy_update();

CREATE TRIGGER assignment_history_update AFTER UPDATE ON escala.assignments FOR EACH ROW
  EXECUTE FUNCTION escala.t_assignment_history_update();

CREATE TRIGGER assignment_no_delete BEFORE DELETE ON escala.assignments FOR EACH ROW
  EXECUTE FUNCTION escala.t_assignment_no_delete();

CREATE TRIGGER slot_policy_insert BEFORE INSERT ON escala.slot_teams FOR EACH ROW
  EXECUTE FUNCTION escala.t_slot_policy_insert();

CREATE TRIGGER slot_history_insert AFTER INSERT ON escala.slot_teams FOR EACH ROW
  EXECUTE FUNCTION escala.t_slot_history_insert();

CREATE TRIGGER hours_policy_insert BEFORE INSERT ON escala.hours_history FOR EACH ROW
  EXECUTE FUNCTION escala.t_hours_policy_insert();

CREATE TRIGGER hours_audit_insert AFTER INSERT ON escala.hours_history FOR EACH ROW
  EXECUTE FUNCTION escala.t_hours_audit_insert();

CREATE TRIGGER duration_guard_insert BEFORE INSERT ON escala.duration FOR EACH ROW
  EXECUTE FUNCTION escala.t_duration_guard_insert();

CREATE TRIGGER duration_track_insert AFTER INSERT ON escala.duration FOR EACH ROW
  EXECUTE FUNCTION escala.t_duration_track_insert();

CREATE TRIGGER slot_policy_update BEFORE UPDATE ON escala.slot_teams FOR EACH ROW
  EXECUTE FUNCTION escala.t_slot_policy_update();

CREATE TRIGGER slot_history_update AFTER UPDATE ON escala.slot_teams FOR EACH ROW
  EXECUTE FUNCTION escala.t_slot_history_update();

CREATE TRIGGER hours_policy_update BEFORE UPDATE ON escala.hours_history FOR EACH ROW
  EXECUTE FUNCTION escala.t_hours_policy_update();

CREATE TRIGGER hours_audit_update AFTER UPDATE ON escala.hours_history FOR EACH ROW
  EXECUTE FUNCTION escala.t_hours_audit_update();

CREATE TRIGGER duration_guard_update BEFORE UPDATE ON escala.duration FOR EACH ROW
  EXECUTE FUNCTION escala.t_duration_guard_update();

CREATE TRIGGER duration_track_update AFTER UPDATE ON escala.duration FOR EACH ROW
  EXECUTE FUNCTION escala.t_duration_track_update();

CREATE TRIGGER history_no_delete BEFORE DELETE ON escala.hours_history FOR EACH ROW
  EXECUTE FUNCTION escala.t_history_no_delete();

CREATE TRIGGER audit_locked_delete BEFORE DELETE ON escala.changes FOR EACH ROW
  EXECUTE FUNCTION escala.t_audit_locked_delete();

CREATE TRIGGER audit_locked_update BEFORE UPDATE ON escala.changes FOR EACH ROW
  EXECUTE FUNCTION escala.t_audit_locked_update();

CREATE TRIGGER active_compatible_team_insert BEFORE INSERT ON escala.slot_teams FOR EACH ROW
  EXECUTE FUNCTION escala.t_active_compatible_team_insert();

CREATE TRIGGER active_compatible_team_update BEFORE UPDATE ON escala.slot_teams FOR EACH ROW
  EXECUTE FUNCTION escala.t_active_compatible_team_update();

CREATE TRIGGER hours_keys_immutable BEFORE UPDATE ON escala.hours_history FOR EACH ROW
  EXECUTE FUNCTION escala.t_hours_keys_immutable();

CREATE TRIGGER registry_calendar_team AFTER UPDATE OF platoon ON escala.people FOR EACH ROW
  EXECUTE FUNCTION escala.t_registry_calendar_team();

-- 4) Acesso: tabelas ficam fechadas para os papéis da API REST do Supabase.
ALTER TABLE access ENABLE ROW LEVEL SECURITY;
ALTER TABLE people ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE duration ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE slot_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE legacy_binding ENABLE ROW LEVEL SECURITY;
ALTER TABLE hours_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE change_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE write_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_feeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_links ENABLE ROW LEVEL SECURITY;
RESET search_path;
