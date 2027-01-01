-- A private place for the owner's own files (the CV). Never public: every read needs the owner's login.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sitio-privado', 'sitio-privado', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create policy sitio_privado_ver on storage.objects for select to authenticated
  using (bucket_id = 'sitio-privado' and (select private.es_dueno()));
create policy sitio_privado_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'sitio-privado' and (select private.es_dueno()));
create policy sitio_privado_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'sitio-privado' and (select private.es_dueno()))
  with check (bucket_id = 'sitio-privado' and (select private.es_dueno()));
