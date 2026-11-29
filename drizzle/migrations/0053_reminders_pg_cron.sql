-- Reminders / summaries scheduler moved INTO the database (owner request 2026-11-29: "move it into the database, free, exact hours,
-- and then the external scheduler can be deleted").
-- Until now an external service outside the project called GET /api/send-booking-reminders?key=... about every 15 minutes, around
-- the clock. Now pg_cron (the same mechanism as the e-mail drafts, migrations 0046 / 0052) calls the same route with POST and the
-- header x-cron-secret = app_settings.email_drafts_cron_secret (admin-only table, secret generated in the database, never in git).
--
-- Schedule: every 15 minutes at minutes 5, 20, 35, 50 (NOT 0/15/30/45: the daily 20:00 digest is heavy and the first run at 20:00 collided
-- with the drafts job that fires at :00, both requests got a 5xx on 2026-11-29 20:00; the offset keeps the two apart), UTC hours 4-22 (= 06:00-00:59 Israel time in winter, 07:00-01:59 in summer). No firing at all from
-- 23:00 to 03:59 UTC. The route itself keeps the night pause 01:00-06:59 Israel time (src/lib/scheduler-quiet.ts) and answers
-- {"quiet":true} without touching the database, so the clock change in March needs NO rewrite of this schedule.
--
-- The external scheduler stays as a harmless FALLBACK: its GET call only runs the jobs when pg_cron has been silent for 25+ minutes
-- (app_settings.scheduler_last_db_call), otherwise it answers {"skipped":"db scheduler active"}. It can be deleted at any time.
--
-- What waits for 07:00 Israel time (the route's night pause): all jobs of the route (reminders, hold reminders, thank-you mails,
-- the follow-up digest, the daily backup). A session before about 08:00 may get its reminder late or not at all.
-- Scheduled mails of /admin/mail-chat are NOT affected (they ride on /api/run-email-drafts, see 0052).
--
-- Idempotent (cron.schedule with an existing job name replaces it). Applied live via query_database AFTER the route change was
-- published (a POST to the old route would only answer 405). Not registered in drizzle.__drizzle_migrations.
-- Turn off: select cron.unschedule('reminders-every-15-min');   (the external fallback then takes over by itself after 25 minutes)

SELECT cron.schedule(
  'reminders-every-15-min',
  '5,20,35,50 4-22 * * *',
  $cmd$
  SELECT net.http_post(
    url := 'https://sweetbabyphoto.shop/api/send-booking-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT value FROM public.app_settings WHERE key = 'email_drafts_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 100000
  );
  $cmd$
);
