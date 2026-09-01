-- ============================================================================
-- Парний товариський матч: я + партнер vs двоє суперників.
--   • create_friendly_doubles(партнер, суперник1, суперник2) → матч 'pending'
--     + ТРИ запрошення (friendly_requests kind 'invite')
--   • respond_friendly_invite тепер груповий: матч стає 'scheduled' (з вікном
--     72 год) лише коли підтвердили ВСІ запрошені; будь-яка відмова розпускає
--     матч і повідомляє решту
--   • рейтинг: сторони kind 'pair' → рахується у doubles автоматично
-- ============================================================================

create or replace function public.create_friendly_doubles(
  p_partner uuid, p_opp1 uuid, p_opp2 uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  others uuid[] := array[p_partner, p_opp1, p_opp2];
  u uuid;
  s1 uuid; s2 uuid; mid uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.is_banned) then
    raise exception 'not allowed';
  end if;
  if p_partner is null or p_opp1 is null or p_opp2 is null
     or array_length(array(select distinct x from unnest(others || uid) x), 1) <> 4 then
    raise exception 'four distinct players required';
  end if;
  foreach u in array others loop
    if exists (select 1 from public.profiles p where p.id = u and p.is_banned)
       or not exists (select 1 from public.profiles p where p.id = u and p.is_onboarding_finished) then
      raise exception 'opponent not found';
    end if;
  end loop;
  insert into public.participants (tournament_id, kind) values (null, 'pair') returning id into s1;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s1, null, uid, 'captain'), (s1, null, p_partner, 'player');
  insert into public.participants (tournament_id, kind) values (null, 'pair') returning id into s2;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (s2, null, p_opp1, 'captain'), (s2, null, p_opp2, 'player');
  insert into public.matches (tournament_id, stage, round, position, side1_id, side2_id, status)
  values (null, 'main', 1, 0, s1, s2, 'pending') returning id into mid;
  foreach u in array others loop
    insert into public.friendly_requests (match_id, user_id, requested_by, kind)
    values (mid, u, uid, 'invite');
    perform private.notify(u, 'request', 'friendly_invite', null, mid,
      jsonb_build_object('proposed_by', uid));
  end loop;
  return mid;
end; $$;
revoke execute on function public.create_friendly_doubles(uuid, uuid, uuid) from public, anon;
grant execute on function public.create_friendly_doubles(uuid, uuid, uuid) to authenticated;

-- груповий accept: матч планується, лише коли підтвердили всі запрошені
create or replace function public.respond_friendly_invite(p_match_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  r public.friendly_requests%rowtype;
  o record;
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
    if not exists (select 1 from public.friendly_requests
                   where match_id = m.id and kind = 'invite' and status = 'pending') then
      update public.matches set status = 'scheduled', deadline_at = now() + interval '72 hours'
        where id = m.id;
      perform private.notify(r.requested_by, 'info', 'friendly_accepted', null, m.id,
        jsonb_build_object('responded_by', uid));
    end if;
  else
    -- відмова будь-кого розпускає матч; сповіщаємо ініціатора і решту запрошених
    perform private.notify(r.requested_by, 'info', 'friendly_declined', null, null,
      jsonb_build_object('responded_by', uid));
    for o in select * from public.friendly_requests
             where match_id = m.id and kind = 'invite' and user_id <> uid loop
      perform private.notify(o.user_id, 'info', 'friendly_declined', null, null,
        jsonb_build_object('responded_by', uid));
    end loop;
    delete from public.matches where id = m.id;
    delete from public.participants where id in (m.side1_id, m.side2_id);
  end if;
end; $$;
