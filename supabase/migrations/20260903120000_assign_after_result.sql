-- ============================================================================
-- «Вказати, хто то був» працює і після внесення рахунку — протягом 72 годин.
-- Після призначення сторона перестає бути анонімною, і рейтинг обох сторін
-- перераховується (матч уже завершений, тож recalc робимо вручну).
-- ============================================================================

create or replace function public.assign_guest_opponent(p_match_id uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches%rowtype;
  uid uuid := auth.uid();
  guest uuid;
  disc public.discipline_type;
  member uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.tournament_id is not null then raise exception 'not a friendly match'; end if;
  if m.status not in ('pending', 'scheduled', 'finished', 'walkover') then
    raise exception 'match is closed';
  end if;
  -- завершений матч можна доповнити лише поки не вийшло вікно рахунку (72 год)
  if m.status in ('finished', 'walkover')
     and coalesce(m.deadline_at, m.created_at + interval '72 hours') < now() then
    raise exception 'window closed';
  end if;
  if private.player_side(m, uid) is null then raise exception 'not allowed'; end if;

  guest := case
    when m.side2_id is not null
      and not exists (select 1 from public.participant_members where participant_id = m.side2_id)
      then m.side2_id
    when m.side1_id is not null
      and not exists (select 1 from public.participant_members where participant_id = m.side1_id)
      then m.side1_id
  end;
  if guest is null then raise exception 'no anonymous side'; end if;
  if p_user is null or p_user = uid then raise exception 'invalid opponent'; end if;
  if exists (select 1 from public.profiles p where p.id = p_user and p.is_banned)
     or not exists (select 1 from public.profiles p where p.id = p_user and p.is_onboarding_finished) then
    raise exception 'opponent not found';
  end if;

  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (guest, null, p_user, 'captain');
  update public.participants set name = null where id = guest;
  perform private.notify(p_user, 'info', 'friendly_assigned', null, m.id,
    jsonb_build_object('proposed_by', uid));

  -- матч уже має результат → перерахувати рейтинг усім учасникам
  if m.status in ('finished', 'walkover') and m.rated then
    select (case kind when 'pair' then 'doubles' else 'singles' end)::public.discipline_type
      into disc from public.participants where id = m.side1_id;
    for member in
      select * from private.members_of(m.side1_id)
      union select * from private.members_of(m.side2_id)
    loop
      perform private.recalc_rating(member, disc);
    end loop;
  end if;
end; $$;
