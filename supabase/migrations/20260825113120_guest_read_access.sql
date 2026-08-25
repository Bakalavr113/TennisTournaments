-- guest mode (§3): anon may read tournaments, participants and matches
-- (names come only through the narrow public_player_names view)
create policy tournaments_select_anon on public.tournaments
  for select to anon using (true);
create policy tournament_players_select_anon on public.tournament_players
  for select to anon using (true);
create policy matches_select_anon on public.matches
  for select to anon using (true);
