-- Players agree on when to play: one side proposes a time (and where), the other side
-- accepts or declines. Accepting writes the time into the match, so everyone sees it in
-- the schedule and the bracket exactly as if an admin had set it. An admin setting the
-- time directly still wins and closes whatever proposal was open.

create table public.match_schedule_proposals (
  match_id uuid primary key references public.matches(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete cascade,
  proposed_by uuid not null references public.profiles(id) on delete cascade,
  scheduled_at timestamptz not null,
  court int,
  location text,
  status public.proposal_status not null default 'pending',
  responded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index match_schedule_proposals_tournament_idx on public.match_schedule_proposals(tournament_id);
alter table public.match_schedule_proposals enable row level security;
-- the tournament page shows «time proposed, waiting for the opponent»; writes only via RPC
create policy schedule_proposals_select on public.match_schedule_proposals
  for select to authenticated using (true);

/** A player of the match proposes when (and where) to play; the other side is asked. */
create or replace function public.propose_match_schedule(
  p_match_id uuid, p_scheduled_at timestamptz, p_court int default null, p_location text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  t public.tournaments%rowtype;
  uid uuid := auth.uid();
  side int;
  opponent uuid;
  member uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match not found'; end if;
  select * into t from public.tournaments where id = m.tournament_id;
  if t.status <> 'active' or m.status <> 'scheduled' then raise exception 'match is not open'; end if;
  if p_scheduled_at is null then raise exception 'time is required'; end if;
  side := private.player_side(m, uid);
  if side is null then raise exception 'not allowed'; end if;

  insert into public.match_schedule_proposals (match_id, tournament_id, proposed_by, scheduled_at, court, location)
  values (m.id, m.tournament_id, uid, p_scheduled_at, p_court, nullif(trim(p_location), ''))
  on conflict (match_id) do update
    set proposed_by = excluded.proposed_by, scheduled_at = excluded.scheduled_at,
        court = excluded.court, location = excluded.location,
        status = 'pending', responded_by = null, updated_at = now();

  -- one open question per match: a newer proposal replaces the earlier one
  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and kind = 'schedule_propose' and resolved_at is null;
  opponent := case when side = 0 then m.side2_id else m.side1_id end;
  for member in select * from private.members_of(opponent) loop
    perform private.notify(member, 'request', 'schedule_propose', m.tournament_id, m.id,
      jsonb_build_object('scheduled_at', p_scheduled_at, 'court', p_court,
                         'location', nullif(trim(p_location), ''), 'proposed_by', uid));
  end loop;
end; $$;
revoke execute on function public.propose_match_schedule(uuid, timestamptz, int, text) from public, anon;
grant execute on function public.propose_match_schedule(uuid, timestamptz, int, text) to authenticated;

/** The other side (or an admin) accepts → the match gets the time; declines → the proposer is told. */
create or replace function public.respond_match_schedule(p_match_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  pr public.match_schedule_proposals%rowtype;
  uid uuid := auth.uid();
  adm boolean := (select private.is_admin());
  my_side int;
  proposer_side int;
  member uuid;
  payload jsonb;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'match not found'; end if;
  select * into pr from public.match_schedule_proposals where match_id = m.id for update;
  if not found or pr.status <> 'pending' then raise exception 'nothing to answer'; end if;
  my_side := private.player_side(m, uid);
  proposer_side := private.player_side(m, pr.proposed_by);
  if not adm and (my_side is null or my_side = proposer_side) then raise exception 'not allowed'; end if;

  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and kind = 'schedule_propose' and resolved_at is null;
  payload := jsonb_build_object('scheduled_at', pr.scheduled_at, 'court', pr.court,
                                'location', pr.location, 'responded_by', uid);

  if p_accept then
    update public.match_schedule_proposals
      set status = 'confirmed', responded_by = uid, updated_at = now() where match_id = m.id;
    -- the generic «time set» trigger stays quiet: the agreement itself is the news
    perform set_config('app.schedule_agreed', 'on', true);
    update public.matches
      set scheduled_at = pr.scheduled_at, court = pr.court, location = pr.location
      where id = m.id;
    perform set_config('app.schedule_agreed', 'off', true);
    for member in
      select * from private.members_of(m.side1_id) union select * from private.members_of(m.side2_id)
    loop
      if member <> uid then
        perform private.notify(member, 'info', 'schedule_accepted', m.tournament_id, m.id, payload);
      end if;
    end loop;
  else
    update public.match_schedule_proposals
      set status = 'rejected', responded_by = uid, updated_at = now() where match_id = m.id;
    for member in
      select * from private.members_of(case when proposer_side = 0 then m.side1_id else m.side2_id end)
    loop
      if member <> uid then
        perform private.notify(member, 'info', 'schedule_declined', m.tournament_id, m.id, payload);
      end if;
    end loop;
  end if;
end; $$;
revoke execute on function public.respond_match_schedule(uuid, boolean) from public, anon;
grant execute on function public.respond_match_schedule(uuid, boolean) to authenticated;

-- time set by hand (admin) → both sides are told as before, and an open proposal is closed;
-- time set through an accepted proposal → nothing extra, respond_match_schedule already told them
create or replace function private.match_schedule_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare member uuid;
begin
  if (new.scheduled_at is distinct from old.scheduled_at or new.court is distinct from old.court)
     and new.side1_id is not null and new.side2_id is not null
     and new.status in ('pending', 'scheduled') then
    if coalesce(current_setting('app.schedule_agreed', true), '') = 'on' then return new; end if;
    update public.match_schedule_proposals
      set status = 'rejected', responded_by = auth.uid(), updated_at = now()
      where match_id = new.id and status = 'pending';
    update public.notifications set resolved_at = now()
      where match_id = new.id and type = 'request' and kind = 'schedule_propose' and resolved_at is null;
    for member in
      select * from private.members_of(new.side1_id)
      union select * from private.members_of(new.side2_id)
    loop
      perform private.notify(member, 'info', 'match_scheduled', new.tournament_id, new.id,
        jsonb_build_object('scheduled_at', new.scheduled_at, 'court', new.court));
    end loop;
  end if;
  return new;
end; $$;
