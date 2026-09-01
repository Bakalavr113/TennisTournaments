-- Парні товариські: хост створює ТРИ pending-запрошення (requested_by однаковий),
-- тож унікальність має бути по (match, kind, хто відповідає, хто ініціював):
-- invite → один pending на запрошеного; join → один pending на охочого.
drop index public.friendly_requests_one_pending;
create unique index friendly_requests_one_pending
  on public.friendly_requests (match_id, kind, user_id, requested_by)
  where status = 'pending';
