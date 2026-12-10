-- Two-way mirror of the WhatsApp conversation table with the photographer site (michalsiboni.co.il).
-- Every row written to public.whatsapp_messages here (incoming message, outgoing message sent from this site or by the bot,
-- delivery-status marker rows, later status / error / file updates) is pushed to the other project, and the same happens
-- the other way round, so both admin screens show ONE conversation and a reply can be written from either site.
--
--   * Here -> photographer: trigger trg_whatsapp_message_mirror posts the row (pg_net) to the photographer's public RPC
--     apply_remote_whatsapp_message (publishable key + shared secret).
--   * Photographer -> here: the photographer's trigger calls apply_remote_whatsapp_message below (same secret).
--   * The shared secret is app_settings.photographer_sync_secret (the same value as the newborn-order sync).
--   * Kill switch: app_settings.whatsapp_mirror = '0' stops pushing AND applying (no key = on).
--   * Loop protection: the receiving RPC sets the transaction-local flag app.syncing, which makes the trigger skip,
--     so a row that arrived from the other site is never sent back.
--   * Only the database is written: the bot, the owner mails and the unanswered-message mail run from the webhook code of
--     the site that really received the delivery from Meta, never for a mirrored row.
--   * Merge rule (the same message can exist twice, e.g. a status callback that beat the send): match by wa_message_id, else
--     by id; the status only moves forward (sent < delivered < read < failed); an "unknown" phone is replaced by the real
--     one; empty fields are filled, existing text is never overwritten; created_at keeps the earliest time.
--   * Deletes are never mirrored.
-- Idempotent.

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.whatsapp_status_rank(s text) RETURNS int
LANGUAGE sql IMMUTABLE SET search_path = public AS $f$
  SELECT CASE s WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 WHEN 'failed' THEN 4 ELSE 0 END
$f$;

CREATE OR REPLACE FUNCTION public.push_whatsapp_message_mirror() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE
  sec text;
BEGIN
  IF current_setting('app.syncing', true) = '1' THEN RETURN NEW; END IF;
  SELECT value INTO sec FROM public.app_settings WHERE key = 'photographer_sync_secret';
  IF sec IS NULL OR coalesce((SELECT value FROM public.app_settings WHERE key = 'whatsapp_mirror'), '1') = '0' THEN
    RETURN NEW;
  END IF;
  BEGIN
    PERFORM net.http_post(
      url := 'https://biwpatdupnwgsqubfjnc.supabase.co/rest/v1/rpc/apply_remote_whatsapp_message',
      headers := jsonb_build_object('Content-Type','application/json', 'apikey', 'sb_publishable_Xle6iIUq9kjHiiuS6XOcFw_hmZuIzjP'),
      body := jsonb_build_object('p_secret', sec, 'p_row', to_jsonb(NEW)),
      timeout_milliseconds := 10000);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'whatsapp mirror push failed: %', SQLERRM;
  END;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.push_whatsapp_message_mirror() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_whatsapp_message_mirror ON public.whatsapp_messages;
CREATE TRIGGER trg_whatsapp_message_mirror
  AFTER INSERT OR UPDATE OF wa_message_id, phone, contact_name, body, media_url, media_type, media_filename, media_mime,
    status, error, business_phone, sent_by
  ON public.whatsapp_messages
  FOR EACH ROW EXECUTE FUNCTION public.push_whatsapp_message_mirror();

-- Receives one row from the photographer site (called through REST with the publishable key, guarded by the shared secret).
CREATE OR REPLACE FUNCTION public.apply_remote_whatsapp_message(p_secret text, p_row jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE
  s text;
  n public.whatsapp_messages;
  e public.whatsapp_messages;
  v_status text;
  i int;
BEGIN
  SELECT value INTO s FROM public.app_settings WHERE key = 'photographer_sync_secret';
  IF s IS NULL OR p_secret IS DISTINCT FROM s THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF coalesce((SELECT value FROM public.app_settings WHERE key = 'whatsapp_mirror'), '1') = '0' THEN
    RETURN jsonb_build_object('ok', true, 'action', 'disabled');
  END IF;
  n := jsonb_populate_record(NULL::public.whatsapp_messages, p_row);
  IF n.direction IS NULL OR n.direction NOT IN ('in', 'out') OR n.phone IS NULL THEN RAISE EXCEPTION 'missing fields'; END IF;
  PERFORM set_config('app.syncing', '1', true);

  FOR i IN 1..2 LOOP
    e := NULL;
    IF n.wa_message_id IS NOT NULL THEN
      SELECT * INTO e FROM public.whatsapp_messages WHERE wa_message_id = n.wa_message_id;
    END IF;
    IF e.id IS NULL AND n.id IS NOT NULL THEN
      SELECT * INTO e FROM public.whatsapp_messages WHERE id = n.id;
    END IF;

    IF e.id IS NOT NULL THEN
      v_status := CASE WHEN public.whatsapp_status_rank(n.status) > public.whatsapp_status_rank(e.status)
                       THEN n.status ELSE e.status END;
      BEGIN
        UPDATE public.whatsapp_messages SET
          wa_message_id = coalesce(e.wa_message_id, n.wa_message_id),
          phone = CASE WHEN e.phone = 'unknown' AND n.phone <> 'unknown' THEN n.phone ELSE e.phone END,
          contact_name = coalesce(e.contact_name, n.contact_name),
          body = coalesce(e.body, n.body),
          media_url = coalesce(e.media_url, n.media_url),
          media_type = coalesce(e.media_type, n.media_type),
          media_filename = coalesce(e.media_filename, n.media_filename),
          media_mime = coalesce(e.media_mime, n.media_mime),
          sent_by = coalesce(e.sent_by, n.sent_by),
          business_phone = coalesce(e.business_phone, n.business_phone),
          status = v_status,
          error = CASE WHEN v_status = 'failed' THEN coalesce(n.error, e.error) ELSE NULL END,
          created_at = least(e.created_at, n.created_at)
        WHERE id = e.id;
      EXCEPTION WHEN unique_violation THEN
        -- the other id of this message already sits in another row: leave this one as it is
        RETURN jsonb_build_object('ok', true, 'action', 'conflict');
      END;
      RETURN jsonb_build_object('ok', true, 'action', 'merge', 'id', e.id);
    END IF;

    BEGIN
      INSERT INTO public.whatsapp_messages (id, wa_message_id, direction, phone, contact_name, body, media_url, media_type,
        status, error, created_at, business_phone, media_filename, media_mime, sent_by)
      VALUES (coalesce(n.id, gen_random_uuid()), n.wa_message_id, n.direction, n.phone, n.contact_name, n.body, n.media_url,
        n.media_type, coalesce(n.status, 'received'), n.error, coalesce(n.created_at, now()), n.business_phone,
        n.media_filename, n.media_mime, n.sent_by);
      RETURN jsonb_build_object('ok', true, 'action', 'insert');
    EXCEPTION WHEN unique_violation THEN
      NULL; -- the same message arrived from two directions at once: look it up again and merge
    END;
  END LOOP;
  RAISE EXCEPTION 'could not apply message';
END $f$;
REVOKE ALL ON FUNCTION public.apply_remote_whatsapp_message(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_remote_whatsapp_message(text, jsonb) TO anon, authenticated, service_role;

-- One-off full push of this site's WhatsApp history (call: select public.sync_all_whatsapp_to_other_site();)
CREATE OR REPLACE FUNCTION public.sync_all_whatsapp_to_other_site() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE
  r public.whatsapp_messages;
  sec text;
  n int := 0;
BEGIN
  SELECT value INTO sec FROM public.app_settings WHERE key = 'photographer_sync_secret';
  IF sec IS NULL THEN RAISE EXCEPTION 'no sync secret'; END IF;
  FOR r IN SELECT * FROM public.whatsapp_messages ORDER BY created_at LOOP
    PERFORM net.http_post(
      url := 'https://biwpatdupnwgsqubfjnc.supabase.co/rest/v1/rpc/apply_remote_whatsapp_message',
      headers := jsonb_build_object('Content-Type','application/json', 'apikey', 'sb_publishable_Xle6iIUq9kjHiiuS6XOcFw_hmZuIzjP'),
      body := jsonb_build_object('p_secret', sec, 'p_row', to_jsonb(r)),
      timeout_milliseconds := 10000);
    n := n + 1;
  END LOOP;
  RETURN n;
END $f$;
REVOKE ALL ON FUNCTION public.sync_all_whatsapp_to_other_site() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_all_whatsapp_to_other_site() TO service_role;

NOTIFY pgrst, 'reload schema';
