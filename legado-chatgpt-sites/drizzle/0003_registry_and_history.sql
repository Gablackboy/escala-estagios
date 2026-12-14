ALTER TABLE people ADD COLUMN email TEXT COLLATE NOCASE;
--> statement-breakpoint
ALTER TABLE people ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1));
--> statement-breakpoint
ALTER TABLE people ADD COLUMN access_enabled INTEGER NOT NULL DEFAULT 1 CHECK(access_enabled IN (0,1));
--> statement-breakpoint
ALTER TABLE people ADD COLUMN role TEXT CHECK(role IN ('viewer','scheduler','auditor'));
--> statement-breakpoint
ALTER TABLE people ADD COLUMN scopes TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(scopes));
--> statement-breakpoint
ALTER TABLE people ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE UNIQUE INDEX people_functional_email ON people(email COLLATE NOCASE) WHERE email IS NOT NULL AND email<>'';
--> statement-breakpoint
CREATE UNIQUE INDEX people_student_number ON people(CAST(num AS INTEGER)) WHERE num<>'' AND num NOT GLOB '*[^0-9]*';
--> statement-breakpoint
ALTER TABLE assignments ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1));
--> statement-breakpoint
ALTER TABLE assignments ADD COLUMN note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE assignments ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE identity_links(person TEXT PRIMARY KEY REFERENCES people(id), uid TEXT NOT NULL UNIQUE, email TEXT NOT NULL COLLATE NOCASE UNIQUE);
--> statement-breakpoint
CREATE TABLE legacy_binding(email TEXT PRIMARY KEY COLLATE NOCASE, person TEXT NOT NULL REFERENCES people(id), team TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE hours_history(id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id), day TEXT NOT NULL CHECK(day IN ('2026-11-28','2026-11-29','2026-12-05','2026-12-06')), type TEXT NOT NULL CHECK(type IN ('AA','ABTR')), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), UNIQUE(person,day,type));
--> statement-breakpoint
CREATE TABLE changes(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), actor TEXT NOT NULL, kind TEXT NOT NULL, slot TEXT, day TEXT, board TEXT, old_person TEXT, new_person TEXT, old_team TEXT, new_team TEXT, fields TEXT, reason TEXT, detail TEXT);
--> statement-breakpoint
CREATE INDEX changes_person_before ON changes(old_person,id);
--> statement-breakpoint
CREATE INDEX changes_person_after ON changes(new_person,id);
--> statement-breakpoint
CREATE INDEX changes_slot ON changes(slot,id);
--> statement-breakpoint
CREATE TABLE change_context(id INTEGER PRIMARY KEY CHECK(id=1), actor TEXT NOT NULL, role TEXT NOT NULL, person TEXT, team TEXT, scopes TEXT NOT NULL, slot TEXT, base_team TEXT, board TEXT, unit TEXT, day TEXT, reason TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE write_checks(ok INTEGER NOT NULL CHECK(ok=1));
--> statement-breakpoint
CREATE TABLE calendar_feeds(person TEXT PRIMARY KEY REFERENCES people(id), token_hash TEXT NOT NULL UNIQUE);
--> statement-breakpoint
CREATE TABLE google_states(state_hash TEXT PRIMARY KEY, person TEXT NOT NULL UNIQUE REFERENCES people(id), uid TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE google_links(person TEXT PRIMARY KEY REFERENCES people(id), email TEXT NOT NULL, secret TEXT NOT NULL, calendar TEXT, version INTEGER NOT NULL DEFAULT 1, synced INTEGER NOT NULL DEFAULT 0, lease TEXT, until_ms INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE VIEW effective_profiles AS SELECT p.id,p.email,p.platoon,p.active,p.access_enabled,
 COALESCE(p.role,CASE WHEN l.team IS NOT NULL THEN 'scheduler' ELSE 'viewer' END) AS profile,
 CASE WHEN p.role IS NOT NULL THEN p.scopes WHEN l.team IS NOT NULL THEN json_array(l.team) ELSE '[]' END AS teams
 FROM people p LEFT JOIN legacy_binding l ON l.rowid=(SELECT MIN(b.rowid) FROM legacy_binding b WHERE b.person=p.id);
--> statement-breakpoint
CREATE TRIGGER registry_guard_insert BEFORE INSERT ON people BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE (c.role='admin' OR (c.role='scheduler' AND (NEW.platoon IN (SELECT value FROM json_each(c.scopes))))))) THEN RAISE(ABORT,'SCOPE_DENIED') END;
 SELECT CASE WHEN NEW.email IS NOT NULL AND (NEW.email<>lower(trim(NEW.email)) OR length(NEW.email)<=14 OR substr(NEW.email,-14)<>'@cbm.pr.gov.br' OR instr(substr(NEW.email,1,length(NEW.email)-14),'@')>0) THEN RAISE(ABORT,'INVALID_EMAIL') END;
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin') OR (NEW.role IS NULL AND NEW.scopes='[]' AND NEW.access_enabled=1)) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER registry_track_insert AFTER INSERT ON people BEGIN
 INSERT OR IGNORE INTO legacy_binding(email,person,team) SELECT NEW.email,NEW.id,COALESCE((SELECT platoon FROM access WHERE email=NEW.email COLLATE NOCASE),'Echo') WHERE NEW.email IS NOT NULL AND (EXISTS(SELECT 1 FROM access WHERE email=NEW.email COLLATE NOCASE)) AND NOT EXISTS(SELECT 1 FROM access_requests WHERE email=NEW.email COLLATE NOCASE AND status='denied');
 INSERT INTO changes(actor,kind,old_person,new_person,old_team,new_team,fields,reason) SELECT actor,'cadastro',NULL,NEW.id,NULL,NEW.platoon,'cadastro',reason FROM change_context;
END;
--> statement-breakpoint
CREATE TRIGGER registry_guard_update BEFORE UPDATE ON people BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE (c.role='admin' OR (c.role='scheduler' AND (NEW.platoon IN (SELECT value FROM json_each(c.scopes))))) AND (c.role='admin' OR (c.role='scheduler' AND (OLD.platoon IN (SELECT value FROM json_each(c.scopes))))))) THEN RAISE(ABORT,'SCOPE_DENIED') END;
 SELECT CASE WHEN NEW.email IS NOT NULL AND (NEW.email<>lower(trim(NEW.email)) OR length(NEW.email)<=14 OR substr(NEW.email,-14)<>'@cbm.pr.gov.br' OR instr(substr(NEW.email,1,length(NEW.email)-14),'@')>0) THEN RAISE(ABORT,'INVALID_EMAIL') END;
 SELECT CASE WHEN NOT (OLD.id=NEW.id AND ((EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin')) OR (NEW.email IS OLD.email AND NEW.role IS OLD.role AND NEW.scopes=OLD.scopes AND NEW.access_enabled=OLD.access_enabled))) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER registry_track_update AFTER UPDATE ON people BEGIN
 INSERT OR IGNORE INTO legacy_binding(email,person,team) SELECT NEW.email,NEW.id,COALESCE((SELECT platoon FROM access WHERE email=NEW.email COLLATE NOCASE),'Echo') WHERE NEW.email IS NOT NULL AND (EXISTS(SELECT 1 FROM access WHERE email=NEW.email COLLATE NOCASE)) AND NOT EXISTS(SELECT 1 FROM access_requests WHERE email=NEW.email COLLATE NOCASE AND status='denied');
 INSERT INTO changes(actor,kind,old_person,new_person,old_team,new_team,fields,reason) SELECT actor,'edição',OLD.id,NEW.id,OLD.platoon,NEW.platoon,trim(CASE WHEN OLD.platoon IS NOT NEW.platoon THEN 'platoon,' ELSE '' END || CASE WHEN OLD.num IS NOT NEW.num THEN 'num,' ELSE '' END || CASE WHEN OLD.name IS NOT NEW.name THEN 'name,' ELSE '' END || CASE WHEN OLD.alias IS NOT NEW.alias THEN 'alias,' ELSE '' END || CASE WHEN OLD.cpf IS NOT NEW.cpf THEN 'cpf,' ELSE '' END || CASE WHEN OLD.masked_cpf IS NOT NEW.masked_cpf THEN 'masked_cpf,' ELSE '' END || CASE WHEN OLD.rg IS NOT NEW.rg THEN 'rg,' ELSE '' END || CASE WHEN OLD.email IS NOT NEW.email THEN 'email,' ELSE '' END || CASE WHEN OLD.active IS NOT NEW.active THEN 'active,' ELSE '' END || CASE WHEN OLD.access_enabled IS NOT NEW.access_enabled THEN 'access_enabled,' ELSE '' END || CASE WHEN OLD.role IS NOT NEW.role THEN 'role,' ELSE '' END || CASE WHEN OLD.scopes IS NOT NEW.scopes THEN 'scopes,' ELSE '' END,','),reason FROM change_context;
END;
--> statement-breakpoint
CREATE TRIGGER registry_no_delete BEFORE DELETE ON people BEGIN
 SELECT RAISE(ABORT,'USE_INACTIVATION');
END;
--> statement-breakpoint
CREATE TRIGGER registry_revoke AFTER UPDATE OF email,active,access_enabled ON people WHEN OLD.email IS NOT NEW.email OR NEW.active=0 OR NEW.access_enabled=0 BEGIN
 DELETE FROM identity_links WHERE person=NEW.id;
 DELETE FROM calendar_feeds WHERE person=NEW.id;
 DELETE FROM google_states WHERE person=NEW.id;
 DELETE FROM google_links WHERE person=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER assignment_policy_insert BEFORE INSERT ON assignments BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.slot=NEW.slot AND c.day=NEW.day AND EXISTS(SELECT 1 FROM people p WHERE p.id=NEW.person AND (NEW.cancelled=1 OR (p.active=1 AND (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)='' OR p.platoon=COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)) AND (c.board<>'GOST' OR p.platoon='Echo'))) AND (c.role='admin' OR (c.role='scheduler' AND (p.platoon IN (SELECT value FROM json_each(c.scopes))) AND (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)=p.platoon OR (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)='' AND c.unit='Piên')) AND (c.board<>'GOST' OR (c.team='Echo' AND ('Echo' IN (SELECT value FROM json_each(c.scopes)))))))))) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER assignment_history_insert AFTER INSERT ON assignments BEGIN
 INSERT INTO changes(actor,kind,slot,day,board,old_person,new_person,old_team,new_team,reason,fields) SELECT c.actor,CASE WHEN NEW.cancelled=1 THEN 'cancelamento'  ELSE 'escalação' END, NEW.slot,NEW.day,c.board,NULL,CASE WHEN NEW.cancelled=0 THEN NEW.person END,(SELECT platoon FROM people WHERE id=NULL),(SELECT platoon FROM people WHERE id=CASE WHEN NEW.cancelled=0 THEN NEW.person END),c.reason,'escala' FROM change_context c;
 UPDATE google_links SET version=version+1 WHERE person IN (NULL,CASE WHEN NEW.cancelled=0 THEN NEW.person END);
END;
--> statement-breakpoint
CREATE TRIGGER assignment_policy_update BEFORE UPDATE ON assignments BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.slot=NEW.slot AND c.day=NEW.day AND EXISTS(SELECT 1 FROM people p WHERE p.id=NEW.person AND (NEW.cancelled=1 OR (p.active=1 AND (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)='' OR p.platoon=COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)) AND (c.board<>'GOST' OR p.platoon='Echo'))) AND (c.role='admin' OR (c.role='scheduler' AND (p.platoon IN (SELECT value FROM json_each(c.scopes))) AND (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)=p.platoon OR (COALESCE((SELECT team FROM slot_teams WHERE slot=NEW.slot),c.base_team)='' AND c.unit='Piên')) AND (c.board<>'GOST' OR (c.team='Echo' AND ('Echo' IN (SELECT value FROM json_each(c.scopes)))))))) AND (OLD.cancelled=1 OR c.role='admin' OR EXISTS(SELECT 1 FROM people p WHERE p.id=OLD.person AND (p.platoon IN (SELECT value FROM json_each(c.scopes))))))) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER assignment_history_update AFTER UPDATE ON assignments BEGIN
 INSERT INTO changes(actor,kind,slot,day,board,old_person,new_person,old_team,new_team,reason,fields) SELECT c.actor,CASE WHEN NEW.cancelled=1 THEN 'cancelamento' WHEN OLD.cancelled=0 AND OLD.person<>NEW.person THEN 'substituição' WHEN OLD.cancelled=0 THEN 'alteração' ELSE 'escalação' END, NEW.slot,NEW.day,c.board,CASE WHEN OLD.cancelled=0 THEN OLD.person END,CASE WHEN NEW.cancelled=0 THEN NEW.person END,(SELECT platoon FROM people WHERE id=CASE WHEN OLD.cancelled=0 THEN OLD.person END),(SELECT platoon FROM people WHERE id=CASE WHEN NEW.cancelled=0 THEN NEW.person END),c.reason,'escala' FROM change_context c;
 UPDATE google_links SET version=version+1 WHERE person IN (CASE WHEN OLD.cancelled=0 THEN OLD.person END,CASE WHEN NEW.cancelled=0 THEN NEW.person END);
END;
--> statement-breakpoint
CREATE TRIGGER assignment_no_delete BEFORE DELETE ON assignments BEGIN
 SELECT RAISE(ABORT,'USE_CANCELLATION');
END;
--> statement-breakpoint
CREATE TRIGGER slot_policy_insert BEFORE INSERT ON slot_teams BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin' AND c.slot=NEW.slot)) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER slot_history_insert AFTER INSERT ON slot_teams BEGIN
 INSERT INTO changes(actor,kind,slot,day,board,old_person,new_person,old_team,new_team,reason,fields) SELECT actor,'designação',NEW.slot,change_context.day,board,a.person,a.person,base_team,NEW.team,reason,'pelotão da vaga' FROM change_context LEFT JOIN (SELECT person FROM assignments WHERE slot=NEW.slot AND cancelled=0) a ON 1;
END;
--> statement-breakpoint
CREATE TRIGGER hours_policy_insert BEFORE INSERT ON hours_history BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE EXISTS(SELECT 1 FROM people p WHERE p.id=NEW.person AND (c.role='admin' OR (c.role='scheduler' AND (p.platoon IN (SELECT value FROM json_each(c.scopes))))) AND (NEW.active=0 OR p.active=1)))) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER hours_audit_insert AFTER INSERT ON hours_history BEGIN
 INSERT INTO changes(actor,kind,day,board,old_person,new_person,old_team,new_team,reason,fields,detail) SELECT c.actor,CASE WHEN NEW.active=0 THEN 'histórico cancelado' ELSE 'horas históricas' END,NEW.day,'Histórico',NULL,NEW.person,p.platoon,p.platoon,c.reason,'horas',NEW.type FROM change_context c JOIN people p ON p.id=NEW.person;
END;
--> statement-breakpoint
CREATE TRIGGER duration_guard_insert BEFORE INSERT ON duration BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin')) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER duration_track_insert AFTER INSERT ON duration BEGIN
 INSERT INTO changes(actor,kind,day,board,reason,fields,detail) SELECT actor,'carga horária',NEW.day,'Operacional',reason,'horas',COALESCE(base_team,'')||' → '||NEW.hours FROM change_context;
 UPDATE google_links SET version=version+1 WHERE person IN (SELECT person FROM assignments WHERE day=NEW.day AND cancelled=0);
END;
--> statement-breakpoint
CREATE TRIGGER slot_policy_update BEFORE UPDATE ON slot_teams BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin' AND c.slot=NEW.slot)) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER slot_history_update AFTER UPDATE ON slot_teams BEGIN
 INSERT INTO changes(actor,kind,slot,day,board,old_person,new_person,old_team,new_team,reason,fields) SELECT actor,'designação',NEW.slot,change_context.day,board,a.person,a.person,OLD.team,NEW.team,reason,'pelotão da vaga' FROM change_context LEFT JOIN (SELECT person FROM assignments WHERE slot=NEW.slot AND cancelled=0) a ON 1;
END;
--> statement-breakpoint
CREATE TRIGGER hours_policy_update BEFORE UPDATE ON hours_history BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE EXISTS(SELECT 1 FROM people p WHERE p.id=NEW.person AND (c.role='admin' OR (c.role='scheduler' AND (p.platoon IN (SELECT value FROM json_each(c.scopes))))) AND (NEW.active=0 OR p.active=1)))) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER hours_audit_update AFTER UPDATE ON hours_history BEGIN
 INSERT INTO changes(actor,kind,day,board,old_person,new_person,old_team,new_team,reason,fields,detail) SELECT c.actor,CASE WHEN NEW.active=0 THEN 'histórico cancelado' ELSE 'horas históricas' END,NEW.day,'Histórico',OLD.person,NEW.person,p.platoon,p.platoon,c.reason,'horas',NEW.type FROM change_context c JOIN people p ON p.id=NEW.person;
END;
--> statement-breakpoint
CREATE TRIGGER duration_guard_update BEFORE UPDATE ON duration BEGIN
 SELECT CASE WHEN NOT (EXISTS(SELECT 1 FROM change_context c WHERE c.role='admin')) THEN RAISE(ABORT,'SCOPE_DENIED') END;
END;
--> statement-breakpoint
CREATE TRIGGER duration_track_update AFTER UPDATE ON duration BEGIN
 INSERT INTO changes(actor,kind,day,board,reason,fields,detail) SELECT actor,'carga horária',NEW.day,'Operacional',reason,'horas',OLD.hours||' → '||NEW.hours FROM change_context;
 UPDATE google_links SET version=version+1 WHERE person IN (SELECT person FROM assignments WHERE day=NEW.day AND cancelled=0);
END;
--> statement-breakpoint
CREATE TRIGGER history_no_delete BEFORE DELETE ON hours_history BEGIN
 SELECT RAISE(ABORT,'USE_CANCELLATION');
END;
--> statement-breakpoint
CREATE TRIGGER audit_locked_delete BEFORE DELETE ON changes BEGIN
 SELECT RAISE(ABORT,'IMMUTABLE_HISTORY');
END;
--> statement-breakpoint
CREATE TRIGGER audit_locked_update BEFORE UPDATE ON changes BEGIN
 SELECT RAISE(ABORT,'IMMUTABLE_HISTORY');
END;
--> statement-breakpoint
DROP TRIGGER compatible_team_insert;
--> statement-breakpoint
DROP TRIGGER compatible_assignment_insert;
--> statement-breakpoint
DROP TRIGGER compatible_assignment_update;
--> statement-breakpoint
CREATE TRIGGER active_compatible_team_insert BEFORE INSERT ON slot_teams WHEN NEW.team<>'' AND EXISTS(SELECT 1 FROM assignments a JOIN people p ON p.id=a.person WHERE a.slot=NEW.slot AND a.cancelled=0 AND p.platoon<>NEW.team) BEGIN
 SELECT RAISE(ABORT,'INCOMPATIBLE_TEAM');
END;
--> statement-breakpoint
CREATE TRIGGER active_compatible_team_update BEFORE UPDATE ON slot_teams WHEN NEW.team<>'' AND EXISTS(SELECT 1 FROM assignments a JOIN people p ON p.id=a.person WHERE a.slot=NEW.slot AND a.cancelled=0 AND p.platoon<>NEW.team) BEGIN
 SELECT RAISE(ABORT,'INCOMPATIBLE_TEAM');
END;

--> statement-breakpoint
CREATE TRIGGER hours_keys_immutable BEFORE UPDATE ON hours_history WHEN NEW.person<>OLD.person OR NEW.day<>OLD.day OR NEW.type<>OLD.type OR NEW.id<>OLD.id BEGIN SELECT RAISE(ABORT,'IMMUTABLE_HISTORY'); END;
--> statement-breakpoint
CREATE TRIGGER registry_calendar_team AFTER UPDATE OF platoon ON people WHEN OLD.platoon<>NEW.platoon BEGIN UPDATE google_links SET version=version+1 WHERE person=NEW.id; END;
