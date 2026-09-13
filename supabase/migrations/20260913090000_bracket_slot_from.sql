-- A bracket can now be drawn before the groups that feed it have finished. A slot that is still
-- waiting remembers the place it belongs to — «g3p2» = group 3, second place — and is filled the
-- moment that place is mathematically settled, without redrawing anything.
alter table public.matches
  add column if not exists side1_from text,
  add column if not exists side2_from text;

alter table public.matches
  drop constraint if exists matches_side_from_shape;

alter table public.matches
  add constraint matches_side_from_shape check (
    (side1_from is null or side1_from ~ '^g[0-9]+p[0-9]+$')
    and (side2_from is null or side2_from ~ '^g[0-9]+p[0-9]+$')
  );

comment on column public.matches.side1_from is
  'group place this slot waits for while the group is still playing, e.g. g3p2';
comment on column public.matches.side2_from is
  'group place this slot waits for while the group is still playing, e.g. g3p2';
