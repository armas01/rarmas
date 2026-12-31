-- Acts as visitors, a stranger and the owner. Always rolls back. Any failed assertion raises.
begin;
create function pg_temp.debe_fallar(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'should have failed: %', q;
end $$;
grant execute on function pg_temp.debe_fallar(text) to anon, authenticated;

set local role anon;
select public.visita_anotar('11111111-1111-4111-8111-111111111111', '{view:pro,read:strategy}', 'linkedin.com', 'SQL test', 'es-CL', 'phone');
select public.visita_anotar('11111111-1111-4111-8111-111111111111', '{click:cv}');
select public.visita_anotar('22222222-2222-4222-8222-222222222222', '{view:card}');
select public.visita_nombre('11111111-1111-4111-8111-111111111111', E'  Ana\n<b>  ');
select public.visita_nombre('33333333-3333-4333-8333-333333333333', 'Nobody');
select pg_temp.debe_fallar('select * from public.sitio_visitantes');
select pg_temp.debe_fallar('select * from public.sitio_pasos');
select pg_temp.debe_fallar('delete from public.sitio_visitantes');
select pg_temp.debe_fallar($q$insert into public.sitio_visitantes (id) values (gen_random_uuid())$q$);
select pg_temp.debe_fallar('select public.visitas_panel(30)');
select pg_temp.debe_fallar($q$select public.visita_anotar(null, '{view:pro}')$q$);
select pg_temp.debe_fallar($q$select public.visita_anotar(gen_random_uuid(), '{}')$q$);
select pg_temp.debe_fallar($q$select public.visita_anotar(gen_random_uuid(), '{typed:secret}')$q$);
select pg_temp.debe_fallar($q$select public.visita_anotar(gen_random_uuid(), '{view:pro}', 'https://x.cl/?q=1')$q$);
select pg_temp.debe_fallar($q$select public.visita_anotar(gen_random_uuid(), array_fill('view:pro'::text, array[21]))$q$);

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","email":"otra@example.com","app_metadata":{"provider":"google"}}', true);
do $$ begin assert (select count(*) from public.sitio_visitantes) = 0, 'stranger sees nobody'; end $$;
select pg_temp.debe_fallar('select public.visitas_panel(30)');

select set_config('request.jwt.claims', '{"role":"authenticated","email":"rodoarmas@gmail.com","app_metadata":{"provider":"google"}}', true);
do $$ declare p jsonb := public.visitas_panel(30); ana jsonb; begin
  ana := (select x from jsonb_array_elements(p -> 'people') x where x ->> 'id' like '1111%');
  assert ana ->> 'name' = 'Ana <b>', 'name is kept, cleaned: ' || (ana ->> 'name');
  assert (ana ->> 'visits')::int = 1, 'same visit counted once';
  assert ana -> 'did' = '["click:cv", "read:strategy"]', 'what they did';
  assert (p ->> 'visitors')::int >= 2, 'two visitors';
  assert not exists (select 1 from public.sitio_visitantes where id::text like '3333%'), 'a name creates nobody';
end $$;

-- Later the same day is a second visit
reset role;
update public.sitio_visitantes set visto = now() - interval '1 hour' where id::text like '1111%';
set local role anon;
select public.visita_anotar('11111111-1111-4111-8111-111111111111', '{view:pro}');
select public.visita_borrar('22222222-2222-4222-8222-222222222222');
reset role;
do $$ begin
  assert (select visitas from public.sitio_visitantes where id::text like '1111%') = 2, 'returning';
  assert not exists (select 1 from public.sitio_pasos where visitante::text like '2222%'), 'deleting takes the steps too';
  insert into public.sitio_pasos (visitante, que)
    select '11111111-1111-4111-8111-111111111111', 'view:pro' from generate_series(1, 300);
end $$;
set local role anon;
select pg_temp.debe_fallar($q$select public.visita_anotar(gen_random_uuid(), '{view:pro}')$q$);
reset role;
rollback;
select 'all assertions passed' as result;
