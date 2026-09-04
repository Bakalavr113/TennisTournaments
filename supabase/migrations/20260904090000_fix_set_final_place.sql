-- ============================================================================
-- Виправлення регресії з M5 (20260831120000_drop_legacy_players):
-- private.set_final_place ще писала дзеркало у public.tournament_players,
-- яку та сама міграція видалила. Тіло SQL-функції у вигляді рядка не має
-- залежності від таблиці, тож drop пройшов, а функція зламалася в рантаймі —
-- і разом із нею присвоєння місць у submit_match_result для турнірних матчів.
-- ============================================================================

create or replace function private.set_final_place(p_participant uuid, p_place int)
returns void language sql security definer set search_path = '' as $$
  update public.participants set final_place = p_place where id = p_participant;
$$;
