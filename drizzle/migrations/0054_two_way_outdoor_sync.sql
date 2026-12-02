-- Owner request 2026-12-02: outdoor clients sync both ways with the photographer site (michalsiboni.co.il),
-- same model as 0044 (newborn). Applied live via query_database, not in the drizzle journal (like 0046-0053). Idempotent.

-- ===== two-way sync of outdoor clients (studio <-> photographer) =====
-- Same model as the newborn sync: an order lives on the site where it was created
-- (external_source IS NULL); the other site keeps a mirror (external_source = 'photographer' here for
-- the other site's orders). Native change -> mirror created/updated/deleted on the other site.
-- Mirror edited -> fields copied back to the native row (only while the mirror-edits switch is '1').
-- Rows written by the sync set app.syncing, which the trigger skips, so nothing echoes back.
-- Gallery, contract, images and package_type_id stay per site.
ALTER TABLE public.outdoor_package_orders
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_id text;
CREATE UNIQUE INDEX IF NOT EXISTS outdoor_package_orders_external_uidx
  ON public.outdoor_package_orders (external_source, external_id) WHERE external_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.outdoor_sync_payload(r public.outdoor_package_orders) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = public AS $f$
  SELECT jsonb_build_object('id', r.id, 'external_source', r.external_source, 'external_id', r.external_id,
    'created_at', r.created_at,
    'package_name', r.package_name,
    'package_description', r.package_description,
    'total_price', r.total_price,
    'contact_name', r.contact_name,
    'contact_phone', r.contact_phone,
    'contact_email', r.contact_email,
    'children_count', r.children_count,
    'children_names', r.children_names,
    'styling_call_date', r.styling_call_date,
    'session_date', r.session_date,
    'session_time', r.session_time,
    'deposit_paid', r.deposit_paid,
    'notes', r.notes,
    'amount_paid', r.amount_paid,
    'last_payment_at', r.last_payment_at,
    'date_deposit_at', r.date_deposit_at,
    'shoot_done_at', r.shoot_done_at,
    'photos_sent_at', r.photos_sent_at,
    'payment_done_at', r.payment_done_at,
    'editing_done_at', r.editing_done_at,
    'album_design_done_at', r.album_design_done_at,
    'printing_done_at', r.printing_done_at,
    'delivered_at', r.delivered_at)
$f$;

CREATE OR REPLACE FUNCTION public.push_outdoor_order_remote() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF current_setting('app.syncing', true) = '1' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'INSERT' AND NEW.external_source IS NOT NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' AND OLD.external_source IS NOT NULL THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' AND NEW.external_source IS NOT NULL AND coalesce((SELECT value FROM public.app_settings WHERE key = 'sync_mirror_edits'), '') <> '1' THEN
    RETURN NEW;
  END IF;
  BEGIN
    PERFORM net.http_post(
      url := 'https://biwpatdupnwgsqubfjnc.supabase.co/rest/v1/rpc/apply_remote_outdoor_order',
      headers := jsonb_build_object('Content-Type','application/json', 'apikey', 'sb_publishable_Xle6iIUq9kjHiiuS6XOcFw_hmZuIzjP'),
      body := jsonb_build_object(
        'p_secret', (SELECT value FROM public.app_settings WHERE key = 'photographer_sync_secret'),
        'p_op', CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END,
        'p_order', CASE WHEN TG_OP = 'DELETE'
          THEN jsonb_build_object('id', OLD.id, 'external_source', OLD.external_source, 'external_id', OLD.external_id)
          ELSE public.outdoor_sync_payload(NEW) END));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'outdoor sync failed: %', SQLERRM;
  END;
  RETURN COALESCE(NEW, OLD);
END $f$;

DROP TRIGGER IF EXISTS trg_push_outdoor_order_remote ON public.outdoor_package_orders;
CREATE TRIGGER trg_push_outdoor_order_remote
  AFTER INSERT OR DELETE OR UPDATE OF package_name, package_description, total_price, contact_name, contact_phone, contact_email, children_count, children_names, styling_call_date, session_date, session_time, deposit_paid, notes, amount_paid, last_payment_at, date_deposit_at, shoot_done_at, photos_sent_at, payment_done_at, editing_done_at, album_design_done_at, printing_done_at, delivered_at
  ON public.outdoor_package_orders FOR EACH ROW EXECUTE FUNCTION public.push_outdoor_order_remote();

CREATE OR REPLACE FUNCTION public.apply_remote_outdoor_order(p_secret text, p_op text, p_order jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE
  s text;
  v_src_id text := p_order->>'id';
  v_src_ext text := p_order->>'external_source';
  v_src_ext_id text := p_order->>'external_id';
  v_row_id uuid;
  v_n int;
BEGIN
  s := (SELECT value FROM public.app_settings WHERE key = 'photographer_sync_secret');
  IF s IS NULL OR p_secret IS DISTINCT FROM s THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF v_src_id IS NULL OR v_src_id = '' THEN RAISE EXCEPTION 'missing id'; END IF;
  PERFORM set_config('app.syncing', '1', true);
  IF v_src_ext IS NULL THEN
    IF p_op = 'delete' THEN
      DELETE FROM public.outdoor_package_orders WHERE external_source = 'photographer' AND external_id = v_src_id;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN jsonb_build_object('ok', true, 'action', 'delete', 'deleted', v_n);
    END IF;
    IF coalesce(p_order->>'contact_name','') = '' OR coalesce(p_order->>'contact_phone','') = '' THEN
      RAISE EXCEPTION 'missing required fields';
    END IF;
    INSERT INTO public.outdoor_package_orders (package_name, package_description, total_price, contact_name, contact_phone, contact_email, children_count, children_names, styling_call_date, session_date, session_time, deposit_paid, notes, amount_paid, last_payment_at, date_deposit_at, shoot_done_at, photos_sent_at, payment_done_at, editing_done_at, album_design_done_at, printing_done_at, delivered_at, created_at, external_source, external_id)
    SELECT x.package_name, x.package_description, x.total_price, x.contact_name, x.contact_phone, x.contact_email, x.children_count, x.children_names, x.styling_call_date, x.session_date, x.session_time, coalesce(x.deposit_paid, false), x.notes, coalesce(x.amount_paid, 0), x.last_payment_at, x.date_deposit_at, x.shoot_done_at, x.photos_sent_at, x.payment_done_at, x.editing_done_at, x.album_design_done_at, x.printing_done_at, x.delivered_at, coalesce(x.created_at, now()), 'photographer', v_src_id
    FROM jsonb_populate_record(NULL::public.outdoor_package_orders, p_order) x
    ON CONFLICT (external_source, external_id) WHERE external_id IS NOT NULL DO UPDATE SET package_name = EXCLUDED.package_name, package_description = EXCLUDED.package_description, total_price = EXCLUDED.total_price, contact_name = EXCLUDED.contact_name, contact_phone = EXCLUDED.contact_phone, contact_email = EXCLUDED.contact_email, children_count = EXCLUDED.children_count, children_names = EXCLUDED.children_names, styling_call_date = EXCLUDED.styling_call_date, session_date = EXCLUDED.session_date, session_time = EXCLUDED.session_time, deposit_paid = EXCLUDED.deposit_paid, notes = EXCLUDED.notes, amount_paid = EXCLUDED.amount_paid, last_payment_at = EXCLUDED.last_payment_at, date_deposit_at = EXCLUDED.date_deposit_at, shoot_done_at = EXCLUDED.shoot_done_at, photos_sent_at = EXCLUDED.photos_sent_at, payment_done_at = EXCLUDED.payment_done_at, editing_done_at = EXCLUDED.editing_done_at, album_design_done_at = EXCLUDED.album_design_done_at, printing_done_at = EXCLUDED.printing_done_at, delivered_at = EXCLUDED.delivered_at
    RETURNING id INTO v_row_id;
    RETURN jsonb_build_object('ok', true, 'action', 'upsert', 'id', v_row_id);
  ELSIF v_src_ext = 'studio' AND v_src_ext_id IS NOT NULL THEN
    IF p_op = 'delete' THEN RETURN jsonb_build_object('ok', true, 'action', 'ignored'); END IF;
    UPDATE public.outdoor_package_orders t SET package_name = x.package_name, package_description = x.package_description, total_price = x.total_price, contact_name = coalesce(x.contact_name, t.contact_name), contact_phone = coalesce(x.contact_phone, t.contact_phone), contact_email = x.contact_email, children_count = x.children_count, children_names = x.children_names, styling_call_date = x.styling_call_date, session_date = x.session_date, session_time = x.session_time, deposit_paid = coalesce(x.deposit_paid, t.deposit_paid), notes = x.notes, amount_paid = coalesce(x.amount_paid, t.amount_paid), last_payment_at = x.last_payment_at, date_deposit_at = x.date_deposit_at, shoot_done_at = x.shoot_done_at, photos_sent_at = x.photos_sent_at, payment_done_at = x.payment_done_at, editing_done_at = x.editing_done_at, album_design_done_at = x.album_design_done_at, printing_done_at = x.printing_done_at, delivered_at = x.delivered_at
    FROM jsonb_populate_record(NULL::public.outdoor_package_orders, p_order) x
    WHERE t.id = v_src_ext_id::uuid AND t.external_source IS NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RETURN jsonb_build_object('ok', true, 'action', 'update', 'updated', v_n);
  END IF;
  RETURN jsonb_build_object('ok', true, 'action', 'ignored');
END $f$;
REVOKE ALL ON FUNCTION public.apply_remote_outdoor_order(text, text, jsonb) FROM public;
GRANT EXECUTE ON FUNCTION public.apply_remote_outdoor_order(text, text, jsonb) TO anon, authenticated, service_role;

-- Full resync of the native orders: select public.sync_all_outdoor_remote();
CREATE OR REPLACE FUNCTION public.sync_all_outdoor_remote() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE r public.outdoor_package_orders; n int := 0;
BEGIN
  FOR r IN SELECT * FROM public.outdoor_package_orders WHERE external_source IS NULL LOOP
    PERFORM net.http_post(url := 'https://biwpatdupnwgsqubfjnc.supabase.co/rest/v1/rpc/apply_remote_outdoor_order',
      headers := jsonb_build_object('Content-Type','application/json', 'apikey', 'sb_publishable_Xle6iIUq9kjHiiuS6XOcFw_hmZuIzjP'),
      body := jsonb_build_object('p_secret', (SELECT value FROM public.app_settings WHERE key = 'photographer_sync_secret'), 'p_op', 'upsert', 'p_order', public.outdoor_sync_payload(r)));
    n := n + 1;
  END LOOP;
  RETURN n;
END $f$;
REVOKE ALL ON FUNCTION public.sync_all_outdoor_remote() FROM public, anon, authenticated;
