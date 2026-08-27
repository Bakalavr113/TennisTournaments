-- pg_cron for the daily deadline reminders (see run_deadline_notifications in the previous migration)
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
select cron.schedule('deadline-notifications', '0 6 * * *', 'select public.run_deadline_notifications()');
