-- E-mail draft assistant schedule by time of day (owner request 2026-11-29: "between 8 and 2 every 8 minutes, between 8 in the
-- evening and 11 every 8 minutes, from 7 to 1 at night every half hour, from 1 to 7 off").
-- pg_cron runs in UTC (cron.timezone = GMT), Israel is UTC+2 in winter, so (winter hours):
--   08:00-13:59 and 20:00-22:59 Israel time  = UTC hours 6-11 and 18-20 -> every 8 minutes   (job 1, historical name)
--   07:00-07:59, 14:00-19:59, 23:00-00:59    = UTC hours 5, 12-17, 21-22 -> every 30 minutes (job 2, new)
--   01:00-06:59 Israel time                  = UTC hours 23, 0-4          -> no cron firing
-- DAYLIGHT SAVING: when Israel moves to UTC+3 (late March 2027) every window above shifts one hour earlier on the clock; these
-- two schedules must then be re-written one hour earlier in UTC (8-minute job hours 5-10,17-19; 30-minute job hours 4,11-16,20-21).
-- The URL, the x-cron-secret header and the 100 s pg_net timeout are exactly as in 0046 (job 2 copies the command of job 1).
-- The window 07:00-01:00, the Shabbat rule (Friday 14:00 -> Saturday 19:00) and the 2.5-minute gap stay enforced by the code
-- (src/lib/email-drafts.server.ts). Scheduled mails of /admin/mail-chat (runDueScheduledMails) ride on the same calls, so they are
-- sent at most 8 / 30 minutes late and not at all between 01:00 and 07:00.
-- Idempotent. Applied live via query_database (not registered in drizzle.__drizzle_migrations).

SELECT cron.alter_job(
  (SELECT jobid FROM cron.job WHERE jobname = 'email-drafts-every-5-min' LIMIT 1),
  schedule := '*/8 6-11,18-20 * * *'
)
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email-drafts-every-5-min');

SELECT cron.schedule(
  'email-drafts-every-30-min',
  '0,30 5,12-17,21-22 * * *',
  (SELECT command FROM cron.job WHERE jobname = 'email-drafts-every-5-min' LIMIT 1)
)
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email-drafts-every-5-min');
