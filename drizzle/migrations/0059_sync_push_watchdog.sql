-- DOCUMENTATION COPY of a change applied LIVE via query_database on 2026-12-16 (like 0046-0058, not in the drizzle journal; the Lovable tool warned that
-- the schema change is not in the project's drizzle migrations: if a later Lovable migration fails because one of these objects already exists, contact Lovable support).
-- STUDIO database. Objects: table public.sync_push_log, trigger function push_newborn_order_to_photographer (logs each push), function
-- public.sync_push_watchdog() (every 10 minutes by pg_cron job `sync-push-watchdog`: classifies pushes from net._http_response, re-pushes a failed upsert up to
-- 3 times, marks `gave_up`; the site job src/lib/sync-watchdog.server.ts mails ONE alert for gave_up rows). The photographer database has the mirror image.

-- Every push of a newborn order to the other site is logged, so a failed push is noticed, retried and reported
-- (owner, 2026-12-16: the only order made on the photographer site never reached the studio and nothing said so).
CREATE TABLE IF NOT EXISTS public.sync_push_log (
  id bigserial PRIMARY KEY,
  request_id bigint,
  order_id uuid,
  op text NOT NULL DEFAULT 'upsert',
  status text NOT NULL DEFAULT 'sent',
  attempts int NOT NULL DEFAULT 1,
  last_error text,
  alerted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz
);
ALTER TABLE public.sync_push_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS sync_push_log_status_idx ON public.sync_push_log (status, alerted);

CREATE OR REPLACE FUNCTION public.push_newborn_order_to_photographer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_req bigint;
BEGIN
  IF current_setting('app.syncing', true) = '1' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'INSERT' AND NEW.external_source IS NOT NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' AND OLD.external_source IS NOT NULL THEN RETURN OLD; END IF;
  -- edits of a mirror row travel back to its native site only while app_settings.sync_mirror_edits = '1'
  IF TG_OP = 'UPDATE' AND NEW.external_source IS NOT NULL
     AND coalesce((SELECT value FROM public.app_settings WHERE key = 'sync_mirror_edits'), '') <> '1' THEN
    RETURN NEW;
  END IF;
  BEGIN
    v_req := net.http_post(
      url := 'https://biwpatdupnwgsqubfjnc.supabase.co/rest/v1/rpc/apply_remote_order',
      headers := jsonb_build_object('Content-Type','application/json', 'apikey', 'sb_publishable_Xle6iIUq9kjHiiuS6XOcFw_hmZuIzjP'),
      body := jsonb_build_object(
        'p_secret', (SELECT value FROM public.app_settings WHERE key = 'photographer_sync_secret'),
        'p_op', CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END,
        'p_order', CASE WHEN TG_OP = 'DELETE'
          THEN jsonb_build_object('id', OLD.id, 'external_source', OLD.external_source, 'external_id', OLD.external_id)
          ELSE public.newborn_sync_payload(NEW) END));
    INSERT INTO public.sync_push_log (request_id, order_id, op)
      VALUES (v_req, COALESCE(NEW.id, OLD.id), CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'photographer sync failed: %', SQLERRM;
    BEGIN
      INSERT INTO public.sync_push_log (order_id, op, status, last_error)
        VALUES (COALESCE(NEW.id, OLD.id), CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END, 'failed', left(SQLERRM, 300));
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END;
  RETURN COALESCE(NEW, OLD);
END $function$;

CREATE OR REPLACE FUNCTION public.sync_push_watchdog()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  x public.sync_push_log;
  resp record;
  r public.newborn_package_orders;
  v_req bigint;
  n_ok int := 0; n_failed int := 0; n_retry int := 0; n_gaveup int := 0;
BEGIN
  -- 1) pushes sent more than 2 minutes ago: look at the answer of the other site
  FOR x IN SELECT * FROM public.sync_push_log WHERE status = 'sent' AND sent_at < now() - interval '2 minutes' ORDER BY id LOOP
    SELECT h.status_code, h.error_msg, h.timed_out INTO resp FROM net._http_response h WHERE h.id = x.request_id;
    IF NOT FOUND THEN
      IF x.sent_at < now() - interval '3 hours' THEN
        UPDATE public.sync_push_log SET status = 'unknown', checked_at = now() WHERE id = x.id;
      END IF;
    ELSIF resp.status_code BETWEEN 200 AND 299 AND coalesce(resp.timed_out, false) = false THEN
      UPDATE public.sync_push_log SET status = 'ok', checked_at = now() WHERE id = x.id;
      n_ok := n_ok + 1;
    ELSE
      UPDATE public.sync_push_log SET status = 'failed', checked_at = now(),
        last_error = left(coalesce(resp.error_msg, 'HTTP ' || coalesce(resp.status_code::text, '?')), 300) WHERE id = x.id;
      n_failed := n_failed + 1;
    END IF;
  END LOOP;
  -- 2) failed pushes: push the order again (up to 3 tries in all); a failed delete cannot be pushed again
  FOR x IN SELECT * FROM public.sync_push_log WHERE status = 'failed' ORDER BY id LOOP
    IF x.op = 'upsert' AND x.attempts < 3 THEN
      SELECT * INTO r FROM public.newborn_package_orders WHERE id = x.order_id;
      IF NOT FOUND THEN
        UPDATE public.sync_push_log SET status = 'ok', last_error = 'order no longer exists', checked_at = now() WHERE id = x.id;
      ELSE
        BEGIN
          v_req := net.http_post(
      url := 'https://biwpatdupnwgsqubfjnc.supabase.co/rest/v1/rpc/apply_remote_order',
      headers := jsonb_build_object('Content-Type','application/json', 'apikey', 'sb_publishable_Xle6iIUq9kjHiiuS6XOcFw_hmZuIzjP'),
      body := jsonb_build_object(
            'p_secret', (SELECT value FROM public.app_settings WHERE key = 'photographer_sync_secret'),
            'p_op', 'upsert', 'p_order', public.newborn_sync_payload(r)));
          UPDATE public.sync_push_log SET request_id = v_req, status = 'sent', attempts = attempts + 1, sent_at = now() WHERE id = x.id;
          n_retry := n_retry + 1;
        EXCEPTION WHEN OTHERS THEN
          UPDATE public.sync_push_log SET attempts = attempts + 1, last_error = left(SQLERRM, 300),
            status = CASE WHEN attempts + 1 >= 3 THEN 'gave_up' ELSE 'failed' END WHERE id = x.id;
        END;
      END IF;
    ELSE
      UPDATE public.sync_push_log SET status = 'gave_up', checked_at = now() WHERE id = x.id;
      n_gaveup := n_gaveup + 1;
    END IF;
  END LOOP;
  -- 3) a retry that is still failing after the third try
  UPDATE public.sync_push_log SET status = 'gave_up' WHERE status = 'failed' AND attempts >= 3;
  DELETE FROM public.sync_push_log WHERE status IN ('ok', 'unknown') AND created_at < now() - interval '30 days';
  RETURN jsonb_build_object('ok', n_ok, 'failed', n_failed, 'retried', n_retry, 'gave_up', n_gaveup);
END $function$;

DO $$ BEGIN
  PERFORM cron.unschedule('sync-push-watchdog');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
SELECT cron.schedule('sync-push-watchdog', '*/10 * * * *', 'SELECT public.sync_push_watchdog()');
