-- keep match/tournament history when a player deletes their account
alter table public.matches
  drop constraint matches_player1_id_fkey,
  add constraint matches_player1_id_fkey foreign key (player1_id) references public.profiles(id) on delete set null,
  drop constraint matches_player2_id_fkey,
  add constraint matches_player2_id_fkey foreign key (player2_id) references public.profiles(id) on delete set null,
  drop constraint matches_winner_id_fkey,
  add constraint matches_winner_id_fkey foreign key (winner_id) references public.profiles(id) on delete set null;
alter table public.tournaments
  drop constraint tournaments_created_by_fkey,
  add constraint tournaments_created_by_fkey foreign key (created_by) references public.profiles(id) on delete set null;

-- monthly matches/wins per user (feeds the trend chart)
create or replace view public.user_stats_monthly with (security_invoker = true) as
select
  u.user_id,
  date_trunc('month', m.created_at)::date as month,
  count(*)::int as matches,
  (count(*) filter (where m.winner_id = u.user_id))::int as wins
from public.matches m
cross join lateral (values (m.player1_id), (m.player2_id)) as u(user_id)
where m.status in ('finished', 'walkover') and u.user_id is not null
group by u.user_id, date_trunc('month', m.created_at)::date;

-- W/L split by opponent singles level (feeds the bar chart)
create or replace view public.user_stats_by_level with (security_invoker = true) as
select
  u.user_id,
  opp.level_singles as opponent_level,
  (count(*) filter (where m.winner_id = u.user_id))::int as wins,
  (count(*) filter (where m.winner_id is not null and m.winner_id <> u.user_id))::int as losses
from public.matches m
cross join lateral (values (m.player1_id, m.player2_id), (m.player2_id, m.player1_id)) as u(user_id, opponent_id)
join public.profiles opp on opp.id = u.opponent_id
where m.status in ('finished', 'walkover') and u.user_id is not null
group by u.user_id, opp.level_singles;

-- recent finished matches per user (feeds the form guide / history list)
create or replace view public.user_recent_matches with (security_invoker = true) as
select
  u.user_id,
  m.id as match_id,
  m.created_at,
  m.score,
  (m.winner_id = u.user_id) as won,
  u.opponent_id,
  op.first_name as opponent_first_name,
  op.last_name as opponent_last_name,
  t.title as tournament_title
from public.matches m
cross join lateral (values (m.player1_id, m.player2_id), (m.player2_id, m.player1_id)) as u(user_id, opponent_id)
left join public.profiles op on op.id = u.opponent_id
join public.tournaments t on t.id = m.tournament_id
where m.status in ('finished', 'walkover') and u.user_id is not null;

-- self-service account deletion (avatar files + auth user; profiles cascades)
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  delete from storage.objects
    where bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke execute on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
