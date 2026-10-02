-- A match's deadline used to be «N days from the moment both sides are known», so whoever finished
-- round 1 early got an earlier round-2 deadline than the rest («до 9 жовт.» while the round ran to
-- the 18th). A deadline now belongs to the round: the latest deadline of the matches feeding this
-- one (their winners via next_match_id, their losers via loser_to_match_id) plus N days — round 1
-- to the 11th, round 2 to the 18th, round 3 to the 25th, however early or late a result lands.
-- Only a match with no dated feeder (a draw's first matches) counts N days from today.
create or replace function private.match_set_deadline()
returns trigger language plpgsql security definer set search_path = '' as $$
declare days int; starts timestamptz; from_feeders timestamptz;
begin
  if new.status = 'scheduled' and (tg_op = 'INSERT' or old.status is distinct from 'scheduled')
     and new.side1_id is not null and new.side2_id is not null and new.deadline_at is null then
    select round_deadline_days, starts_at into days, starts from public.tournaments where id = new.tournament_id;
    if days is not null and starts is null then
      -- days are added on the Kyiv calendar, so a round still ends at 23:59 across the DST switch
      select (max(f.deadline_at) at time zone 'Europe/Kyiv' + make_interval(days => days))
               at time zone 'Europe/Kyiv' into from_feeders
      from public.matches f
      where f.next_match_id = new.id or f.loser_to_match_id = new.id;
      new.deadline_at := coalesce(
        from_feeders,
        date_trunc('day', now()) + make_interval(days => days + 1) - interval '1 second' -- end of day N
      );
    end if;
  end if;
  return new;
end; $$;
