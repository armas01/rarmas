-- The owner's private files: a visitor and a stranger see nothing. Always rolls back.
begin;
create function pg_temp.debe_fallar(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'should have failed: %', q;
end $$;
grant execute on function pg_temp.debe_fallar(text) to anon, authenticated;
do $$ begin
  assert not (select public from storage.buckets where id = 'sitio-privado'), 'the bucket is private';
end $$;
insert into storage.objects (bucket_id, name) values ('sitio-privado', 'prueba-sql.pdf');

set local role anon;
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'sitio-privado') = 0, 'visitor sees no files';
end $$;
select pg_temp.debe_fallar($q$insert into storage.objects (bucket_id, name) values ('sitio-privado', 'x.pdf')$q$);

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","email":"otra@example.com","app_metadata":{"provider":"google"}}', true);
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'sitio-privado') = 0, 'stranger sees no files';
end $$;
select pg_temp.debe_fallar($q$insert into storage.objects (bucket_id, name) values ('sitio-privado', 'x.pdf')$q$);

select set_config('request.jwt.claims', '{"role":"authenticated","email":"rodoarmas@gmail.com","app_metadata":{"provider":"google"}}', true);
do $$ begin
  assert (select count(*) from storage.objects where name = 'prueba-sql.pdf') = 1, 'owner sees the file';
  insert into storage.objects (bucket_id, name) values ('sitio-privado', 'prueba-sql-2.pdf');
end $$;
reset role;
rollback;
select 'all assertions passed' as result;
