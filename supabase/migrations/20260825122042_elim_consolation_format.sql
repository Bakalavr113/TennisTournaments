-- format #2: knockout with drop-down placement bracket — every place is contested;
-- a first-round loss caps the best achievable place (60 players → 33)
alter type tournament_format add value if not exists 'elim_consolation';
