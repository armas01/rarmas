-- card_stats needs no elevated rights: the owner may read the counts, nobody else can.
alter function public.card_stats(int) security invoker;
grant select on public.card_events to authenticated;
create policy dueno_lee on public.card_events for select to authenticated using ((select private.es_dueno()));
