-- Besides 120 a minute, at most 2,000 anonymous counts a day, so nobody can fill the database.
create or replace function private.card_events_limite() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.card_events where at > now() - interval '1 minute') >= 120
     or (select count(*) from public.card_events where at > now() - interval '1 day') >= 2000 then
    raise exception 'too many events' using errcode = '54000';
  end if;
  return new;
end $$;
