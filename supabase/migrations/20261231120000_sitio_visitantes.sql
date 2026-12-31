-- Visitors who accepted the cookie. Its token is a random uuid that says nothing about the person.
-- Visitors can only record, add their name and delete, each with their own token. Only the owner reads.

create table public.sitio_visitantes (
  id uuid primary key,
  nombre text check (length(nombre) between 1 and 60),
  creado timestamptz not null default now(),
  visto timestamptz not null default now(),
  visitas int not null default 1,
  origen text check (origen ~ '^[a-z0-9.-]{1,60}$'),
  evento text check (length(evento) <= 40),
  idioma text check (idioma ~ '^[A-Za-z-]{2,5}$'),
  aparato text check (aparato in ('phone', 'computer'))
);
create index sitio_visitantes_visto on public.sitio_visitantes (visto);

create table public.sitio_pasos (
  id bigint generated always as identity primary key,
  visitante uuid not null references public.sitio_visitantes (id) on delete cascade,
  que text not null check (que ~ '^(view|read|click):[a-z0-9-]{1,30}$'),
  at timestamptz not null default now()
);
create index sitio_pasos_visitante on public.sitio_pasos (visitante, at);
create index sitio_pasos_at on public.sitio_pasos (at);

revoke all on public.sitio_visitantes, public.sitio_pasos from public, anon, authenticated;
grant select, delete on public.sitio_visitantes to authenticated;
grant select on public.sitio_pasos to authenticated;
alter table public.sitio_visitantes enable row level security;
alter table public.sitio_pasos enable row level security;
create policy dueno_lee on public.sitio_visitantes for select to authenticated using ((select private.es_dueno()));
create policy dueno_borra on public.sitio_visitantes for delete to authenticated using ((select private.es_dueno()));
create policy dueno_lee on public.sitio_pasos for select to authenticated using ((select private.es_dueno()));

-- Records what a visitor did. A new visit starts after 30 quiet minutes.
create function public.visita_anotar(
  token uuid, pasos text[], origen text default null, evento text default null,
  idioma text default null, aparato text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if token is null or coalesce(cardinality(pasos), 0) not between 1 and 20 then
    raise exception 'bad request' using errcode = '22023';
  end if;
  -- Across everyone, so nobody can fill the database; then for one token.
  if (select count(*) from public.sitio_pasos p where p.at > now() - interval '1 minute') >= 300
     or (select count(*) from public.sitio_pasos p where p.at > now() - interval '1 day') >= 10000
     or (select count(*) from public.sitio_pasos p where p.visitante = token and p.at > now() - interval '1 day') >= 300 then
    raise exception 'too many events' using errcode = '54000';
  end if;
  insert into public.sitio_visitantes as v (id, origen, evento, idioma, aparato)
  values (token, visita_anotar.origen, nullif(visita_anotar.evento, ''), visita_anotar.idioma, visita_anotar.aparato)
  on conflict (id) do update set
    visitas = v.visitas + (v.visto < now() - interval '30 minutes')::int,
    evento = coalesce(excluded.evento, v.evento),
    visto = now();
  insert into public.sitio_pasos (visitante, que) select token, q from unnest(pasos) q;
end $$;

-- Saves the name, without control characters. Only for a token that already exists.
create function public.visita_nombre(token uuid, nombre text) returns void
  language sql security definer set search_path = '' as $$
  update public.sitio_visitantes v
  set nombre = nullif(left(btrim(regexp_replace(visita_nombre.nombre, '[[:cntrl:]]+', ' ', 'g')), 60), '')
  where v.id = token;
$$;

create function public.visita_borrar(token uuid) returns void
  language sql security definer set search_path = '' as $$
  delete from public.sitio_visitantes v where v.id = token;
$$;

revoke execute on function public.visita_anotar(uuid, text[], text, text, text, text),
  public.visita_nombre(uuid, text), public.visita_borrar(uuid) from public;
grant execute on function public.visita_anotar(uuid, text[], text, text, text, text),
  public.visita_nombre(uuid, text), public.visita_borrar(uuid) to anon, authenticated;

-- Everything the private dashboard shows. Runs with the caller's own rights.
create function public.visitas_panel(days int) returns jsonb
  language plpgsql stable security invoker set search_path = '' as $$
declare
  desde timestamptz := now() - make_interval(days => least(greatest(coalesce(days, 30), 1), 365));
begin
  if not private.es_dueno() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (
    with v as (select * from public.sitio_visitantes where visto >= desde),
    p as (select * from public.sitio_pasos where at >= desde),
    e as (select * from public.card_events where at >= desde and kind = 'view')
    select jsonb_build_object(
      'views', (select count(*) from e),
      'visitors', (select count(*) from v),
      'returning', (select count(*) from v where visitas > 1),
      'named', (select count(*) from v where nombre is not null),
      'byDay', coalesce((select jsonb_agg(t order by t.day) from (
        select (at at time zone 'America/Santiago')::date as day, count(*) as views from e group by 1) t), '[]'),
      'origins', coalesce((select jsonb_agg(t order by t.n desc, t.name) from (
        select coalesce(origen, 'direct') as name, count(*) as n from v group by 1 order by 2 desc limit 8) t), '[]'),
      'steps', coalesce((select jsonb_agg(t order by t.n desc, t.name) from (
        select que as name, count(distinct visitante) as n from p group by 1) t), '[]'),
      'people', coalesce((select jsonb_agg(t order by t.seen desc) from (
        select v.id, v.nombre as name, v.visitas as visits, v.creado as first, v.visto as seen, v.origen as origin,
          v.evento as event, v.idioma as lang, v.aparato as device,
          coalesce((select jsonb_agg(distinct p.que) from p where p.visitante = v.id and p.que not like 'view:%'), '[]') as did
        from v order by v.visto desc limit 100) t), '[]')
    )
  );
end $$;
revoke execute on function public.visitas_panel(int) from public, anon;
grant execute on function public.visitas_panel(int) to authenticated;

-- Forgets by itself: visitors not seen for 12 months, and any step older than that.
select cron.schedule('sitio-olvidar', '23 7 * * *', $$
  delete from public.sitio_visitantes where visto < now() - interval '12 months';
  delete from public.sitio_pasos where at < now() - interval '12 months';
$$);
