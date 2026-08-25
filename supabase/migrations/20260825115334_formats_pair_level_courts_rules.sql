-- all common amateur tennis formats (v1 implements single_elim; rest UI-disabled)
alter type tournament_format add value if not exists 'round_robin';
alter type tournament_format add value if not exists 'americano';
alter type tournament_format add value if not exists 'mexicano';
alter type tournament_format add value if not exists 'compass';
alter type tournament_format add value if not exists 'ladder';

alter table public.tournaments
  -- doubles: minimum SUM of both partners' doubles levels (e.g. 10 → 3+7 ok, 3+6 conflicted)
  add column pair_level_min int check (pair_level_min between 2 and 14),
  -- how many courts the admin reserves for this tournament (drives group-split suggestions)
  add column courts int check (courts >= 1),
  -- регламент: scoring rules (no-ad, super tie-break, ...), free text for v1
  add column rules text;
