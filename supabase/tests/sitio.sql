-- Acts as a visitor, a stranger and the owner. Always rolls back. Any failed assertion raises.
begin;
create function pg_temp.debe_fallar(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'should have failed: %', q;
end $$;
grant execute on function pg_temp.debe_fallar(text) to anon, authenticated;
insert into public.sitio_proyectos (id, nombre) values ('prueba-sql', 'Prueba');

-- Visitor
set local role anon;
select pg_temp.debe_fallar('select * from public.sitio_proyectos');
select pg_temp.debe_fallar('select * from public.sitio_checks');
select pg_temp.debe_fallar('select * from public.card_events');
select pg_temp.debe_fallar('delete from public.card_events');
select pg_temp.debe_fallar('select public.soy_dueno()');
select pg_temp.debe_fallar('select public.card_stats(30)');
select pg_temp.debe_fallar($q$insert into public.card_events (kind) values ('x')$q$);
select pg_temp.debe_fallar($q$insert into public.card_events (kind) values (null)$q$);
select pg_temp.debe_fallar($q$insert into public.card_events (kind, at) values ('view', '2020-01-01')$q$);
insert into public.card_events (kind, page, event, source, lang) values ('view', 'card', 'SQL test', 'qr', 'es-CL');

-- Signed in with another account
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","email":"otra@example.com","app_metadata":{"provider":"google"}}', true);
do $$ begin
  assert not public.soy_dueno(), 'stranger is not the owner';
  assert (select count(*) from public.sitio_proyectos) = 0, 'stranger sees no projects';
  assert (select count(*) from public.card_events) = 0, 'stranger sees no counts';
end $$;
select pg_temp.debe_fallar('select public.card_stats(30)');
select pg_temp.debe_fallar($q$insert into public.sitio_proyectos (id, nombre) values ('robo', 'Robo')$q$);

-- Right email, wrong provider
select set_config('request.jwt.claims', '{"role":"authenticated","email":"rodoarmas@gmail.com","app_metadata":{"provider":"email"}}', true);
do $$ begin assert not public.soy_dueno(), 'only the Google login counts'; end $$;

-- Owner
select set_config('request.jwt.claims', '{"role":"authenticated","email":"rodoarmas@gmail.com","app_metadata":{"provider":"google"}}', true);
do $$ begin
  assert public.soy_dueno(), 'owner is recognised';
  assert (select count(*) from public.sitio_proyectos where id = 'prueba-sql') = 1, 'owner sees projects';
  insert into public.sitio_checks (proyecto, item, estado) values ('prueba-sql', 'unit-tests', 'done');
  assert (public.card_stats(30) -> 'bySource' ->> 'qr')::int >= 1, 'owner sees stats';
end $$;
select pg_temp.debe_fallar($q$insert into public.sitio_proyectos (id, nombre, url) values ('mala', 'Mala', 'javascript:alert(1)')$q$);
select pg_temp.debe_fallar($q$insert into public.sitio_proyectos (id, nombre, url) values ('mala', 'Mala', '//evil.cl')$q$);

-- Rate limit: fill the minute, then one more
reset role;
do $$ begin
  for i in 1..120 loop
    begin insert into public.card_events (kind) values ('view'); exception when sqlstate '54000' then exit; end;
  end loop;
end $$;
set local role anon;
select pg_temp.debe_fallar($q$insert into public.card_events (kind) values ('view')$q$);
reset role;

-- Daily cap: older events in the last day count too
delete from public.card_events;
alter table public.card_events disable trigger limite;
insert into public.card_events (kind, at) select 'view', now() - interval '2 hours' from generate_series(1, 2000);
alter table public.card_events enable trigger limite;
set local role anon;
select pg_temp.debe_fallar($q$insert into public.card_events (kind) values ('view')$q$);
reset role;
select 'all assertions passed' as result;
rollback;
