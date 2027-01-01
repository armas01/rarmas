-- More detail about a visit that was accepted: how far they scroll, how long they stay, the first page and
-- the campaign in the link. Calls without the new arguments keep working.
alter table public.sitio_pasos drop constraint sitio_pasos_que_check;
alter table public.sitio_pasos add constraint sitio_pasos_que_check
  check (que ~ '^(view|read|click|scroll|time):[a-z0-9-]{1,30}$');
alter table public.sitio_visitantes
  add column entrada text check (entrada ~ '^/[A-Za-z0-9/_-]{0,59}$'),
  add column utm jsonb check (jsonb_typeof(utm) = 'object' and length(utm::text) <= 500);

drop function public.visita_anotar(uuid, text[], text, text, text, text);
create function public.visita_anotar(
  token uuid, pasos text[], origen text default null, evento text default null,
  idioma text default null, aparato text default null, entrada text default null, utm jsonb default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  campana jsonb;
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
  -- Only the five known keys, each a short plain text.
  if jsonb_typeof(visita_anotar.utm) = 'object' then
    select jsonb_object_agg(k, left(visita_anotar.utm ->> k, 60)) into campana
    from unnest(array['source', 'medium', 'campaign', 'content', 'term']) k
    where visita_anotar.utm ->> k ~ '^[A-Za-z0-9_ .+-]+$';
  end if;
  insert into public.sitio_visitantes as v (id, origen, evento, idioma, aparato, entrada, utm)
  values (token, visita_anotar.origen, nullif(visita_anotar.evento, ''), visita_anotar.idioma, visita_anotar.aparato,
    visita_anotar.entrada, campana)
  on conflict (id) do update set
    visitas = v.visitas + (v.visto < now() - interval '30 minutes')::int,
    evento = coalesce(excluded.evento, v.evento),
    entrada = coalesce(v.entrada, excluded.entrada),
    utm = coalesce(excluded.utm, v.utm),
    visto = now();
  insert into public.sitio_pasos (visitante, que) select token, q from unnest(pasos) q;
end $$;
revoke execute on function public.visita_anotar(uuid, text[], text, text, text, text, text, jsonb) from public;
grant execute on function public.visita_anotar(uuid, text[], text, text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.visitas_panel(days int) returns jsonb
  language plpgsql stable security invoker set search_path = '' as $$
declare
  n int := least(greatest(coalesce(days, 30), 1), 365);
  hoy date := (now() at time zone 'America/Santiago')::date;
  -- Whole days in Santiago, today included. Before: the same stretch, n days earlier.
  desde timestamptz := (hoy - (n - 1))::timestamp at time zone 'America/Santiago';
  antes timestamptz := desde - make_interval(days => n);
  hasta timestamptz := now() - make_interval(days => n);
begin
  if not private.es_dueno() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (
    with p as (
      select visitante, que, at, (at at time zone 'America/Santiago')::date as dia
      from public.sitio_pasos where at >= antes
    ),
    ahora as (
      select visitante, jsonb_agg(distinct que) as did, jsonb_agg(distinct dia) as dias, max(dia) as ultimo
      from p where at >= desde group by 1
    ),
    previo as (select visitante, max(dia) as ultimo from p where at < hasta group by 1),
    e as (select at from public.card_events where kind = 'view' and at >= antes)
    select jsonb_build_object(
      'now', now(),
      'today', hoy,
      'views', (select count(*) from e where at >= desde),
      'before', (
        select jsonb_build_object(
          'views', (select count(*) from e where at < hasta),
          'visitors', count(*),
          'returning', count(*) filter (where a.ultimo > (v.creado at time zone 'America/Santiago')::date),
          'named', count(*) filter (where v.nombre is not null))
        from previo a join public.sitio_visitantes v on v.id = a.visitante),
      'byDay', coalesce((select jsonb_agg(t order by t.day) from (
        select (at at time zone 'America/Santiago')::date as day, count(*) as views
        from e where at >= desde group by 1) t), '[]'),
      'people', coalesce((select jsonb_agg(t order by t.seen desc) from (
        select v.id, v.nombre as name, v.visitas as visits, v.creado as first, v.visto as seen, v.origen as origin,
          v.evento as event, v.entrada as entry, v.utm, v.idioma as lang, v.aparato as device, a.did, a.dias as days,
          a.ultimo > (v.creado at time zone 'America/Santiago')::date as back,
          v.atendido is not null as done
        from ahora a join public.sitio_visitantes v on v.id = a.visitante
        order by v.visto desc limit 500) t), '[]')
    )
  );
end $$;
