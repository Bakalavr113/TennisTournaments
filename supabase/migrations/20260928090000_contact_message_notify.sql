-- A message left in «Зв'язатися» only reached the `contact_messages` table, where somebody had
-- to go and look. Each new row now calls the `contact-notify` Edge Function, which emails the
-- club through Brevo.
--
-- The call is asynchronous (pg_net) so a slow mail API can never hold up — or fail — the insert
-- the visitor is waiting on. The function URL and the shared secret live in Vault rather than in
-- this file: the body of a Postgres function is world-readable, a secret in it would not be one.
create extension if not exists pg_net;

create or replace function private.contact_message_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hook_url text;
  hook_secret text;
begin
  select decrypted_secret into hook_url from vault.decrypted_secrets where name = 'contact_hook_url';
  select decrypted_secret into hook_secret from vault.decrypted_secrets where name = 'contact_hook_secret';
  -- not wired up yet (or a restored copy of the database): keep the message, skip the email
  if hook_url is null or hook_secret is null then return new; end if;

  perform net.http_post(
    url := hook_url,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-webhook-secret', hook_secret
    ),
    body := jsonb_build_object('record', to_jsonb(new))
  );
  return new;
end;
$$;

drop trigger if exists contact_message_notify on public.contact_messages;

create trigger contact_message_notify
  after insert on public.contact_messages
  for each row execute function private.contact_message_notify();
