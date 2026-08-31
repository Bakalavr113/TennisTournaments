-- ============================================================================
-- Participant abstraction, step M1 (see PLAN-participants.md):
--   • participants («сторона»: single / pair / team) + participant_members
--   • backfill from tournament_players / tournament_pairs
--   • one-way sync triggers tournament_players → participants — the transition
--     bridge while the frontend still writes the legacy tables (dropped at M5)
-- ============================================================================

create type public.participant_kind as enum ('single', 'pair', 'team');

create table public.participants (
  id             uuid primary key default gen_random_uuid(),
  -- nullable by design: a future standalone match has sides outside any tournament
  tournament_id  uuid references public.tournaments(id) on delete cascade,
  kind           public.participant_kind not null default 'single',
  name           text,                                  -- team name; single/pair derive it from members
  seed           int check (seed > 0),
  final_place    int check (final_place > 0),
  is_reserve     boolean not null default false,
  group_no       int,
  registered_at  timestamptz not null default now(),
  legacy_pair_id uuid                                   -- transition only: maps tournament_pairs.id (dropped at M5)
);
create index participants_tournament_idx on public.participants (tournament_id);
create unique index participants_legacy_pair_idx on public.participants (legacy_pair_id)
  where legacy_pair_id is not null;

create table public.participant_members (
  participant_id uuid not null references public.participants(id) on delete cascade,
  -- denormalized copy of participants.tournament_id → cheap "one participant per user per tournament"
  tournament_id  uuid references public.tournaments(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  role           text not null default 'player' check (role in ('captain', 'player')),
  primary key (participant_id, user_id)
);
create unique index participant_members_one_per_tournament
  on public.participant_members (tournament_id, user_id) where tournament_id is not null;
create index participant_members_user_idx on public.participant_members (user_id);

-- RLS: read like tournament_players (guests see the roster); writes go only through
-- security-definer sync triggers / RPCs, so plain users get no direct write policy.
alter table public.participants enable row level security;
alter table public.participant_members enable row level security;
create policy participants_select on public.participants
  for select to anon, authenticated using (true);
create policy participants_admin_all on public.participants
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy participant_members_select on public.participant_members
  for select to anon, authenticated using (true);
create policy participant_members_admin_all on public.participant_members
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- ===== helpers ===============================================================

/** The participant a user belongs to in a tournament (null = not registered). */
create or replace function private.participant_of(p_tournament uuid, p_user uuid)
returns uuid language sql security definer set search_path = '' stable as $$
  select participant_id from public.participant_members
  where tournament_id = p_tournament and user_id = p_user
$$;

/** Representative user of a side — its captain (legacy player1_id/player2_id mirror). */
create or replace function private.captain_of(p_participant uuid)
returns uuid language sql security definer set search_path = '' stable as $$
  select user_id from public.participant_members
  where participant_id = p_participant
  order by case role when 'captain' then 0 else 1 end, user_id
  limit 1
$$;

-- ===== backfill ==============================================================

-- pairs → one participant per tournament_pairs row (captain = earliest registered member)
insert into public.participants (tournament_id, kind, seed, final_place, is_reserve, group_no, registered_at, legacy_pair_id)
select pr.tournament_id, 'pair', min(tp.seed), min(tp.final_place), bool_and(tp.is_reserve),
       min(tp.group_no), min(tp.registered_at), pr.id
from public.tournament_pairs pr
join public.tournament_players tp on tp.pair_id = pr.id
group by pr.id, pr.tournament_id;

insert into public.participant_members (participant_id, tournament_id, user_id, role)
select p.id, tp.tournament_id, tp.user_id,
       case when row_number() over (partition by tp.pair_id order by tp.registered_at, tp.user_id) = 1
            then 'captain' else 'player' end
from public.tournament_players tp
join public.participants p on p.legacy_pair_id = tp.pair_id
where tp.pair_id is not null;

-- unpaired rows → own participant (in a doubles tournament: a pair still waiting for a partner)
do $$
declare r record; pid uuid; disc public.discipline_type;
begin
  for r in select tp.* from public.tournament_players tp where tp.pair_id is null loop
    select discipline into disc from public.tournaments where id = r.tournament_id;
    insert into public.participants (tournament_id, kind, seed, final_place, is_reserve, group_no, registered_at)
    values (r.tournament_id, case when disc = 'doubles' then 'pair' else 'single' end::public.participant_kind,
            r.seed, r.final_place, r.is_reserve, r.group_no, r.registered_at)
    returning id into pid;
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (pid, r.tournament_id, r.user_id, 'captain');
  end loop;
end $$;

-- ===== transition bridge: tournament_players → participants ==================

create or replace function private.tp_sync_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pid uuid; disc public.discipline_type;
begin
  if new.pair_id is not null then
    select id into pid from public.participants where legacy_pair_id = new.pair_id;
  end if;
  if pid is null then
    select discipline into disc from public.tournaments where id = new.tournament_id;
    insert into public.participants (tournament_id, kind, seed, final_place, is_reserve, group_no, registered_at, legacy_pair_id)
    values (new.tournament_id, case when disc = 'doubles' then 'pair' else 'single' end::public.participant_kind,
            new.seed, new.final_place, new.is_reserve, new.group_no, new.registered_at, new.pair_id)
    returning id into pid;
  end if;
  insert into public.participant_members (participant_id, tournament_id, user_id, role)
  values (pid, new.tournament_id, new.user_id,
          case when exists (select 1 from public.participant_members where participant_id = pid)
               then 'player' else 'captain' end)
  on conflict do nothing;
  return new;
end; $$;
create trigger tp_sync_insert after insert on public.tournament_players
  for each row execute function private.tp_sync_insert();

create or replace function private.tp_sync_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pid uuid; disc public.discipline_type;
begin
  pid := private.participant_of(new.tournament_id, new.user_id);
  if new.pair_id is distinct from old.pair_id then
    -- moving between sides: detach (drop an emptied side), attach to the pair's side
    if pid is not null then
      delete from public.participant_members where participant_id = pid and user_id = new.user_id;
      delete from public.participants p where p.id = pid
        and not exists (select 1 from public.participant_members pm where pm.participant_id = p.id);
      pid := null;
    end if;
    if new.pair_id is not null then
      select id into pid from public.participants where legacy_pair_id = new.pair_id;
    end if;
    if pid is null then
      select discipline into disc from public.tournaments where id = new.tournament_id;
      insert into public.participants (tournament_id, kind, seed, final_place, is_reserve, group_no, registered_at, legacy_pair_id)
      values (new.tournament_id, case when disc = 'doubles' then 'pair' else 'single' end::public.participant_kind,
              new.seed, new.final_place, new.is_reserve, new.group_no, new.registered_at, new.pair_id)
      returning id into pid;
    end if;
    insert into public.participant_members (participant_id, tournament_id, user_id, role)
    values (pid, new.tournament_id, new.user_id,
            case when exists (select 1 from public.participant_members
                              where participant_id = pid and user_id <> new.user_id)
                 then 'player' else 'captain' end)
    on conflict do nothing;
  end if;
  if pid is not null then
    -- legacy code writes the same seed/place/… to every pair member — last write wins is fine
    update public.participants set seed = new.seed, final_place = new.final_place,
      is_reserve = new.is_reserve, group_no = new.group_no
      where id = pid
        and (seed is distinct from new.seed or final_place is distinct from new.final_place
             or is_reserve is distinct from new.is_reserve or group_no is distinct from new.group_no);
  end if;
  return new;
end; $$;
create trigger tp_sync_update after update on public.tournament_players
  for each row execute function private.tp_sync_update();

create or replace function private.tp_sync_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  pid := private.participant_of(old.tournament_id, old.user_id);
  if pid is not null then
    delete from public.participant_members where participant_id = pid and user_id = old.user_id;
    delete from public.participants p where p.id = pid
      and not exists (select 1 from public.participant_members pm where pm.participant_id = p.id);
  end if;
  return old;
end; $$;
create trigger tp_sync_delete after delete on public.tournament_players
  for each row execute function private.tp_sync_delete();
