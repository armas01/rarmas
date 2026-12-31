-- The dashboard: people with their days and steps, the period before to compare, and follow-ups.
alter table public.sitio_visitantes add column atendido timestamptz;
grant update (atendido) on public.sitio_visitantes to authenticated;
create policy dueno_atiende on public.sitio_visitantes for update to authenticated
  using ((select private.es_dueno())) with check ((select private.es_dueno()));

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
          v.evento as event, v.idioma as lang, v.aparato as device, a.did, a.dias as days,
          a.ultimo > (v.creado at time zone 'America/Santiago')::date as back,
          v.atendido is not null as done
        from ahora a join public.sitio_visitantes v on v.id = a.visitante
        order by v.visto desc limit 500) t), '[]')
    )
  );
end $$;
