-- ============================================================================
-- Friendly matches, step 2 (consent + open seeks):
--   • a challenge must be ACCEPTED: create_friendly_match(opponent) leaves the
--     match 'pending' + a friendly_requests row; respond_friendly_invite(...)
--   • open seek («шукаю суперника»): create_friendly_match(null) → side2 empty;
--     request_join_friendly(match) asks, the host confirms via respond_friendly_join
--   • notifications: friendly_invite / friendly_join (requests with actions),
--     friendly_accepted / friendly_declined (info),
--     removed_from_tournament — a member removed by someone else (admin)
-- ============================================================================

create type public.friendly_request_kind as enum ('invite', 'join');

create table public.friendly_requests (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,      -- who must respond
  requested_by uuid not null references public.profiles(id) on delete cascade, -- who initiated
  kind public.friendly_request_kind not null,
  status public.proposal_status not null default 'pending',
  created_at timestamptz not null default now()
);
create index friendly_requests_match_idx on public.friendly_requests (match_id);
create index friendly_requests_user_idx on public.friendly_requests (user_id) ;
create unique index friendly_requests_one_pending
  on public.friendly_requests (match_id, requested_by) where status = 'pending';

alter table public.friendly_requests enable row level security;
create policy friendly_requests_select on public.friendly_requests
  for select to authenticated
  using (user_id = (select auth.uid()) or requested_by = (select auth.uid()) or (select private.is_admin()));
-- writes only through the RPCs below (security definer)

-- ===== create: invite (needs consent) or open seek ===========================
create or replace function public.create_friendly_match(p_opponent uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s1 uuid; s2 uuid; mid uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s1;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s1, null, uid, 'captain');

  if p_opponent is null then
    -- open seek: the board shows it, joiners ask via request_join_friendly
    insert into public.matches (tournament_id, stage, round, position, side1_id, status)
    values (null, 'main', 1, 0, s1, 'pending') returning id into mid;
    return mid;
  end if;

  if p_opponent = uid then raise exception 'invalid opponent'; end if;
  if exists (select 1 from public.profiles p where p.id = p_opponent and p.is_banned)
     or not exists (select 1 from public.profiles p where p.id = p_opponent and p.is_onboarding_finished) then
    raise exception 'opponent not found';
  end if;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s2;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s2, null, p_opponent, 'captain');
  insert into public.matches (tournament_id, stage, round, position, side1_id, side2_id, status)
  values (null, 'main', 1, 0, s1, s2, 'pending') returning id into mid;
  insert into public.friendly_requests (match_id, user_id, requested_by, kind)
  values (mid, p_opponent, uid, 'invite');
  perform private.notify(p_opponent, 'request', 'friendly_invite', null, mid,
    jsonb_build_object('proposed_by', uid));
  return mid;
end; $$;
revoke execute on function public.create_friendly_match(uuid) from public, anon;
grant execute on function public.create_friendly_match(uuid) to authenticated;

-- ===== the invitee answers ===================================================
create or replace function public.respond_friendly_invite(p_match_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  r public.friendly_requests%rowtype;
  uid uuid := auth.uid();
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  select * into r from public.friendly_requests
    where match_id = m.id and kind = 'invite' and user_id = uid and status = 'pending' for update;
  if not found then raise exception 'nothing to respond'; end if;

  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null and user_id = uid;
  if p_accept then
    update public.friendly_requests set status = 'confirmed' where id = r.id;
    update public.matches set status = 'scheduled' where id = m.id;
    perform private.notify(r.requested_by, 'info', 'friendly_accepted', null, m.id,
      jsonb_build_object('responded_by', uid));
  else
    perform private.notify(r.requested_by, 'info', 'friendly_declined', null, null,
      jsonb_build_object('responded_by', uid));
    delete from public.matches where id = m.id;
    delete from public.participants where id in (m.side1_id, m.side2_id);
  end if;
end; $$;
revoke execute on function public.respond_friendly_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_friendly_invite(uuid, boolean) to authenticated;

-- ===== joining an open seek ==================================================
create or replace function public.request_join_friendly(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  host uuid;
  rid uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null or m.side2_id is not null or m.status <> 'pending' then
    raise exception 'match is not open';
  end if;
  if uid is null or exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if exists (select 1 from private.members_of(m.side1_id) s where s = uid) then
    raise exception 'own match';
  end if;
  host := private.captain_of(m.side1_id);
  insert into public.friendly_requests (match_id, user_id, requested_by, kind)
  values (m.id, host, uid, 'join') returning id into rid;
  perform private.notify(host, 'request', 'friendly_join', null, m.id,
    jsonb_build_object('requested_by', uid, 'request_id', rid));
end; $$;
revoke execute on function public.request_join_friendly(uuid) from public, anon;
grant execute on function public.request_join_friendly(uuid) to authenticated;

-- ===== the host answers a join request =======================================
create or replace function public.respond_friendly_join(p_request_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.friendly_requests%rowtype;
  o public.friendly_requests%rowtype;
  m public.matches%rowtype;
  uid uuid := auth.uid();
  s2 uuid;
begin
  select * into r from public.friendly_requests where id = p_request_id for update;
  if not found or r.kind <> 'join' or r.status <> 'pending' or r.user_id is distinct from uid then
    raise exception 'nothing to respond';
  end if;
  select * into m from public.matches where id = r.match_id for update;

  update public.notifications set resolved_at = now()
    where match_id = m.id and type = 'request' and resolved_at is null
      and payload->>'request_id' = r.id::text;

  if not p_accept then
    update public.friendly_requests set status = 'rejected' where id = r.id;
    perform private.notify(r.requested_by, 'info', 'friendly_declined', null, m.id,
      jsonb_build_object('responded_by', uid));
    return;
  end if;

  if m.side2_id is not null or m.status <> 'pending' then raise exception 'match is not open'; end if;
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s2;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s2, null, r.requested_by, 'captain');
  update public.matches set side2_id = s2, status = 'scheduled' where id = m.id;
  update public.friendly_requests set status = 'confirmed' where id = r.id;
  perform private.notify(r.requested_by, 'info', 'friendly_accepted', null, m.id,
    jsonb_build_object('responded_by', uid));
  -- the seat is taken: close the other pending join requests
  for o in select * from public.friendly_requests
           where match_id = m.id and kind = 'join' and status = 'pending' and id <> r.id loop
    update public.friendly_requests set status = 'rejected' where id = o.id;
    update public.notifications set resolved_at = now()
      where match_id = m.id and type = 'request' and resolved_at is null
        and payload->>'request_id' = o.id::text;
    perform private.notify(o.requested_by, 'info', 'friendly_declined', null, m.id,
      jsonb_build_object('responded_by', uid));
  end loop;
end; $$;
revoke execute on function public.respond_friendly_join(uuid, boolean) from public, anon;
grant execute on function public.respond_friendly_join(uuid, boolean) to authenticated;

-- ===== cancel: tell everyone still waiting ===================================
create or replace function public.cancel_friendly_match(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  r record;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  if m.status in ('finished', 'walkover') then raise exception 'match is finished'; end if;
  if private.player_side(m, uid) is null and not (select private.is_admin()) then
    raise exception 'not allowed';
  end if;
  for r in select * from public.friendly_requests where match_id = m.id and status = 'pending' loop
    perform private.notify(
      case when r.requested_by = uid then r.user_id else r.requested_by end,
      'info', 'friendly_declined', null, null, jsonb_build_object('responded_by', uid));
  end loop;
  delete from public.matches where id = m.id;
  delete from public.participants where id in (m.side1_id, m.side2_id);
end; $$;

-- ===== removed from a tournament by someone else (admin) =====================
create or replace function private.pm_removed_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.tournament_id is null then return old; end if;                    -- friendly sides
  if auth.uid() is not distinct from old.user_id then return old; end if;  -- self-leave
  if not exists (select 1 from public.tournaments t where t.id = old.tournament_id) then
    return old;                                                            -- tournament deletion cascade
  end if;
  perform private.notify(old.user_id, 'info', 'removed_from_tournament', old.tournament_id, null, '{}'::jsonb);
  return old;
end; $$;
create trigger pm_removed_notify after delete on public.participant_members
  for each row execute function private.pm_removed_notify();
