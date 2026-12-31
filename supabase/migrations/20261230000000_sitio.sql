-- rarmas.cl: owner-only projects and checklists, and anonymous counts.
-- Runs in the "agricultura" Supabase project, which already defines
-- private.es_dueno() and public.soy_dueno().

create table public.sitio_proyectos (
  id text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  nombre text not null check (length(nombre) between 1 and 80),
  url text check (length(url) <= 300 and url ~ '^(https://[^[:space:]]+|/[a-z0-9/_-]*)$' and url !~ '^//'),
  resumen text not null default '' check (length(resumen) <= 200),
  estado text not null default '' check (length(estado) <= 40),
  creado timestamptz not null default now()
);

create table public.sitio_checks (
  proyecto text not null references public.sitio_proyectos (id) on delete cascade,
  item text not null check (item ~ '^[a-z0-9-]{1,60}$'),
  estado text not null check (estado in ('todo', 'done', 'na')),
  nota text not null default '' check (length(nota) <= 500),
  actualizado timestamptz not null default now(),
  primary key (proyecto, item)
);

create table public.card_events (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('view', 'save', 'share', 'copy', 'whatsapp')),
  page text not null default 'card' check (page in ('card', 'pro', 'life')),
  event text check (length(event) <= 40),
  source text not null default 'direct' check (source in ('qr', 'link', 'direct')),
  lang text check (length(lang) <= 5),
  at timestamptz not null default now()
);
create index card_events_at on public.card_events (at);

-- Supabase grants everything on new tables by default: take it all back, then give the minimum.
revoke all on public.sitio_proyectos, public.sitio_checks, public.card_events from public, anon, authenticated;
grant select, insert, update, delete on public.sitio_proyectos, public.sitio_checks to authenticated;
grant insert (kind, page, event, source, lang) on public.card_events to anon, authenticated;

alter table public.sitio_proyectos enable row level security;
alter table public.sitio_checks enable row level security;
alter table public.card_events enable row level security;

create policy dueno_todo on public.sitio_proyectos for all to authenticated
  using ((select private.es_dueno())) with check ((select private.es_dueno()));
create policy dueno_todo on public.sitio_checks for all to authenticated
  using ((select private.es_dueno())) with check ((select private.es_dueno()));
create policy cualquiera_cuenta on public.card_events for insert to anon, authenticated with check (true);

-- At most 120 counts per minute across all visitors.
create function private.card_events_limite() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.card_events where at > now() - interval '1 minute') >= 120 then
    raise exception 'too many events' using errcode = '54000';
  end if;
  return new;
end $$;
revoke execute on function private.card_events_limite() from public, anon, authenticated;
create trigger limite before insert on public.card_events
  for each row execute function private.card_events_limite();

create function public.card_stats(days int) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  desde timestamptz := now() - make_interval(days => least(greatest(coalesce(days, 30), 1), 3650));
begin
  if not private.es_dueno() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (
    with e as (select * from public.card_events where at >= desde and page = 'card')
    select jsonb_build_object(
      'totals', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from e group by kind) t), '{}'),
      'bySource', coalesce((select jsonb_object_agg(source, n)
        from (select source, count(*) n from e where kind = 'view' group by source) t), '{}'),
      'byEvent', coalesce((select jsonb_agg(t order by t.views desc, t.last desc) from (
        select coalesce(event, '') as event,
          count(*) filter (where kind = 'view') as views,
          count(*) filter (where kind = 'save') as saves,
          count(*) filter (where kind in ('share', 'copy', 'whatsapp')) as shares,
          max(at) as last
        from e group by 1) t), '[]'),
      'byDay', coalesce((select jsonb_agg(t order by t.day) from (
        select (at at time zone 'America/Santiago')::date as day,
          count(*) filter (where kind = 'view') as views,
          count(*) filter (where kind = 'save') as saves
        from e group by 1) t), '[]')
    )
  );
end $$;

revoke execute on function public.card_stats(int) from public, anon;
grant execute on function public.card_stats(int) to authenticated;
