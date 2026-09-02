-- ============================================================================
-- Запрошення конкретного гравця в ІСНУЮЧИЙ товариський івент.
-- (create_friendly_match(opponent) створює новий матч; тут хост кличе когось
--  у вже опублікований івент — той приймає через respond_friendly_invite.)
-- ============================================================================

create or replace function public.invite_to_friendly(p_match_id uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  s2 uuid;
  lvl int;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  if m.status <> 'pending' or m.side2_id is not null then raise exception 'match is not open'; end if;
  if not exists (select 1 from private.members_of(m.side1_id) s where s = uid) then
    raise exception 'not allowed';
  end if;
  if p_user is null or exists (select 1 from private.members_of(m.side1_id) s where s = p_user) then
    raise exception 'invalid opponent';
  end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.is_banned)
     or not exists (select 1 from public.profiles p where p.id = p_user and p.is_onboarding_finished) then
    raise exception 'opponent not found';
  end if;
  if m.level_min is not null or m.level_max is not null then
    select level_singles into lvl from public.profiles where id = p_user;
    if lvl is null or lvl < coalesce(m.level_min, 1) or lvl > coalesce(m.level_max, 7) then
      raise exception 'level out of range';
    end if;
  end if;

  -- сторона суперника створюється одразу; матч лишається pending до згоди
  insert into public.participants (tournament_id, kind) values (null, 'single') returning id into s2;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s2, null, p_user, 'captain');
  update public.matches set side2_id = s2 where id = m.id;

  insert into public.friendly_requests (match_id, user_id, requested_by, kind)
  values (m.id, p_user, uid, 'invite');
  perform private.notify(p_user, 'request', 'friendly_invite', null, m.id,
    jsonb_build_object('proposed_by', uid));
end; $$;
revoke execute on function public.invite_to_friendly(uuid, uuid) from public, anon;
grant execute on function public.invite_to_friendly(uuid, uuid) to authenticated;

-- відмова на запрошення в опублікований івент повертає його в пошук,
-- а не видаляє (сам івент створив хост і хоче далі шукати суперника)
create or replace function public.respond_friendly_invite(p_match_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  r public.friendly_requests%rowtype;
  o record;
  uid uuid := auth.uid();
  invited_side uuid;
  is_event boolean;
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
    if not exists (select 1 from public.friendly_requests
                   where match_id = m.id and kind = 'invite' and status = 'pending') then
      update public.matches set status = 'scheduled',
        deadline_at = greatest(now(), coalesce(scheduled_at, now())) + interval '72 hours'
        where id = m.id;
      perform private.notify(r.requested_by, 'info', 'friendly_accepted', null, m.id,
        jsonb_build_object('responded_by', uid));
    end if;
    return;
  end if;

  perform private.notify(r.requested_by, 'info', 'friendly_declined', null, m.id,
    jsonb_build_object('responded_by', uid));
  update public.friendly_requests set status = 'rejected' where id = r.id;

  -- івент (is_open не null) → знімаємо запрошеного, матч знову у пошуку
  is_event := m.is_open is not null;
  if is_event then
    invited_side := (
      select pm.participant_id from public.participant_members pm
      where pm.participant_id in (m.side1_id, m.side2_id) and pm.user_id = uid
    );
    if invited_side is not null and invited_side <> m.side1_id then
      update public.matches set side2_id = null where id = m.id;
      delete from public.participants where id = invited_side;
    end if;
    return;
  end if;

  -- прямий виклик / парний матч: відмова розпускає матч
  for o in select * from public.friendly_requests
           where match_id = m.id and kind = 'invite' and user_id <> uid loop
    perform private.notify(o.user_id, 'info', 'friendly_declined', null, null,
      jsonb_build_object('responded_by', uid));
  end loop;
  delete from public.matches where id = m.id;
  delete from public.participants where id in (m.side1_id, m.side2_id);
end; $$;
