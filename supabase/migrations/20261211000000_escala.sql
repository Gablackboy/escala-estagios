-- Escala CFP: schema próprio (escala), sem tocar em nenhuma tabela existente do projeto.
-- Os dados ficam fora da API REST; o servidor acessa somente via funções public.escala_* (service_role).
create schema if not exists escala;
revoke all on schema escala from public;

create table if not exists escala.access (email text primary key, platoon text not null);
create table if not exists escala.people (
  id text primary key, platoon text not null, num text not null, name text not null,
  alias text not null, cpf text not null unique, rg text not null, masked_cpf text,
  unique (platoon, num));
create table if not exists escala.assignments (
  slot text primary key, person text not null references escala.people(id), day text not null);
create table if not exists escala.duration (day text primary key, hours integer not null);
create table if not exists escala.access_requests (
  email text primary key, created timestamptz not null default now(), status text not null default 'pending');
create table if not exists escala.slot_teams (slot text primary key, team text not null);

alter table escala.access enable row level security;
alter table escala.people enable row level security;
alter table escala.assignments enable row level security;
alter table escala.duration enable row level security;
alter table escala.access_requests enable row level security;
alter table escala.slot_teams enable row level security;

create or replace function escala.check_team() returns trigger
language plpgsql set search_path = escala, pg_temp as $$
begin
  if tg_table_name = 'slot_teams' then
    if new.team <> '' and exists (select 1 from assignments a join people p on p.id = a.person
        where a.slot = new.slot and p.platoon <> new.team) then
      raise exception 'INCOMPATIBLE_TEAM';
    end if;
  else
    if exists (select 1 from slot_teams t join people p on p.id = new.person
        where t.slot = new.slot and t.team <> '' and t.team <> p.platoon) then
      raise exception 'INCOMPATIBLE_TEAM';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists compatible_team on escala.slot_teams;
create trigger compatible_team before insert or update on escala.slot_teams
  for each row execute function escala.check_team();
drop trigger if exists compatible_assignment on escala.assignments;
create trigger compatible_assignment before insert or update of person on escala.assignments
  for each row execute function escala.check_team();

-- ===== Funções chamadas pelo servidor (security definer, só service_role) =====
create or replace function public.escala_access(p_email text) returns jsonb
language sql security definer set search_path = escala, pg_temp as $$
  select jsonb_build_object(
    'platoon', (select platoon from access where email = p_email),
    'status', (select status from access_requests where email = p_email));
$$;

create or replace function public.escala_request_access(p_email text) returns void
language sql security definer set search_path = escala, pg_temp as $$
  insert into access_requests(email) values (p_email) on conflict do nothing;
$$;

create or replace function public.escala_teams() returns jsonb
language sql security definer set search_path = escala, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('slot', slot, 'team', team)), '[]'::jsonb) from slot_teams;
$$;

create or replace function public.escala_state(p_admin boolean, p_scope text, p_echo text) returns jsonb
language sql security definer set search_path = escala, pg_temp as $$
  select jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'platoon', platoon, 'num', num,
        'name', name, 'alias', alias, 'cpf', coalesce(masked_cpf, cpf), 'rg', rg)
        order by platoon, lpad(num, 8, '0')), '[]'::jsonb)
      from people where p_admin or platoon = p_scope),
    'assigned', (select coalesce(jsonb_agg(jsonb_build_object('slot', a.slot, 'id', p.id, 'alias', p.alias,
        'platoon', p.platoon)), '[]'::jsonb) from assignments a join people p on p.id = a.person),
    'durations', (select coalesce(jsonb_object_agg(day, hours), '{}'::jsonb) from duration),
    'pending', (select coalesce(jsonb_agg(jsonb_build_object('email', email,
        'created', to_char(created at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')) order by created), '[]'::jsonb)
      from access_requests where p_admin and status = 'pending'),
    'access', (select coalesce(jsonb_agg(jsonb_build_object('email', email, 'platoon', platoon)
        order by email), '[]'::jsonb) from access where p_admin),
    'echoRequested', exists (select 1 from access_requests where email = p_echo));
$$;

create or replace function public.escala_person(p_id text) returns jsonb
language sql security definer set search_path = escala, pg_temp as $$
  select (select jsonb_build_object('id', id, 'platoon', platoon, 'num', num, 'name', name, 'alias', alias,
      'cpf', coalesce(masked_cpf, cpf), 'rg', rg) from people where id = p_id);
$$;

create or replace function public.escala_pdf() returns jsonb
language sql security definer set search_path = escala, pg_temp as $$
  select jsonb_build_object(
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('slot', a.slot, 'name', p.name, 'alias', p.alias,
        'cpf', coalesce(p.masked_cpf, p.cpf), 'rg', p.rg)), '[]'::jsonb)
      from assignments a join people p on p.id = a.person),
    'durations', (select coalesce(jsonb_object_agg(day, hours), '{}'::jsonb) from duration));
$$;

create or replace function public.escala_set_duration(p_day text, p_hours integer) returns void
language sql security definer set search_path = escala, pg_temp as $$
  insert into duration(day, hours) values (p_day, p_hours)
  on conflict (day) do update set hours = excluded.hours;
$$;

create or replace function public.escala_set_teams(p_keys jsonb, p_team text) returns void
language sql security definer set search_path = escala, pg_temp as $$
  insert into slot_teams(slot, team) select jsonb_array_elements_text(p_keys), p_team
  on conflict (slot) do update set team = excluded.team;
$$;

create or replace function public.escala_set_access(p_email text, p_platoon text) returns void
language plpgsql security definer set search_path = escala, pg_temp as $$
begin
  insert into access(email, platoon) values (p_email, p_platoon)
  on conflict (email) do update set platoon = excluded.platoon;
  delete from access_requests where email = p_email;
end $$;

create or replace function public.escala_revoke_access(p_email text) returns void
language plpgsql security definer set search_path = escala, pg_temp as $$
begin
  delete from access where email = p_email;
  insert into access_requests(email, status) values (p_email, 'denied')
  on conflict (email) do update set status = 'denied';
end $$;

create or replace function public.escala_import_people(p_rows jsonb) returns integer
language plpgsql security definer set search_path = escala, pg_temp as $$
declare n integer;
begin
  insert into people(id, platoon, num, name, alias, cpf, rg, masked_cpf)
  select id, platoon, num, name, alias, cpf, rg, masked_cpf
  from jsonb_to_recordset(p_rows) as r(id text, platoon text, num text, name text, alias text,
                                        cpf text, rg text, masked_cpf text);
  get diagnostics n = row_count;
  return n;
end $$;

-- Retorna o número de linhas alteradas (0 = conflito/sem permissão).
create or replace function public.escala_assign(p_slot text, p_person text, p_day text, p_old text,
  p_admin boolean, p_scope text, p_base_team text) returns integer
language plpgsql security definer set search_path = escala, pg_temp as $$
declare n integer;
begin
  if coalesce(p_old, '') = '' then
    if coalesce(p_person, '') = '' then return 1; end if;
    insert into assignments(slot, person, day)
    select p_slot, p_person, p_day
    where p_admin or coalesce((select team from slot_teams where slot = p_slot), p_base_team) = p_scope
    on conflict do nothing;
  elsif coalesce(p_person, '') <> '' then
    update assignments set person = p_person
    where slot = p_slot and person = p_old
      and exists (select 1 from people where id = assignments.person and (p_admin or platoon = p_scope))
      and (p_admin or coalesce((select team from slot_teams where slot = p_slot), p_base_team) = p_scope);
  else
    delete from assignments
    where slot = p_slot and person = p_old
      and exists (select 1 from people where id = assignments.person and (p_admin or platoon = p_scope))
      and (p_admin or coalesce((select team from slot_teams where slot = p_slot), p_base_team) = p_scope);
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- Somente o servidor (chave secreta / service_role) pode chamar as funções.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'escala\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
