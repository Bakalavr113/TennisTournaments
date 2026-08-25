create or replace view public.user_awards
with (security_invoker = true) as
select
  tp.user_id,
  count(*) filter (where tp.final_place = 1) as gold,
  count(*) filter (where tp.final_place = 2) as silver,
  count(*) filter (where tp.final_place = 3) as bronze,
  count(*) filter (where tp.final_place > 3 and tp.final_place <= t.prize_places) as other_prizes
from public.tournament_players tp
join public.tournaments t on t.id = tp.tournament_id
where t.status = 'finished' and tp.final_place is not null
group by tp.user_id;
