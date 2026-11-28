-- E-mail draft assistant every 3 minutes (owner request 2026-11-29: "every 3 minutes, from 7 in the morning until 1 at night").
-- Only the schedule of the existing pg_cron job changes (the job keeps its historical name `email-drafts-every-5-min`); the
-- URL, the x-cron-secret header and the 100 s pg_net timeout stay exactly as in 0046. The window (07:00-01:00 Israel time, crosses
-- midnight), the Shabbat rule (off Friday 14:00 -> Saturday 19:00) and the 2.5-minute gap are enforced by the code
-- (src/lib/email-drafts.server.ts), so the cron itself fires around the clock.
-- Idempotent. Applied live via query_database (not registered in drizzle.__drizzle_migrations).

SELECT cron.alter_job(
  (SELECT jobid FROM cron.job WHERE jobname = 'email-drafts-every-5-min' LIMIT 1),
  schedule := '*/3 * * * *'
)
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email-drafts-every-5-min');
