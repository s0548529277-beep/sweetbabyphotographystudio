-- ROLLBACK of drizzle/migrations/0055_security_lockdown.sql (written 2026-12-05 before the change).
-- Only use it if a caller breaks; it re-opens the holes the Lovable scan reported.

-- 1. Previous grants (all eight functions were executable by anon + authenticated; the last three also by PUBLIC)
grant execute on function public.adjust_loyalty_credit(uuid, numeric, text) to anon, authenticated;
grant execute on function public.spend_loyalty_credit(uuid, numeric) to anon, authenticated;
grant execute on function public.adjust_subscription_pass_entries(uuid, integer) to anon, authenticated;
grant execute on function public.redeem_subscription_pass_entry(uuid, date) to anon, authenticated;
grant execute on function public.run_readonly_query(text) to anon, authenticated;
grant execute on function public.count_item_reservations(uuid, date, date) to public, anon, authenticated;
grant execute on function public.push_newborn_order_to_photographer() to public, anon, authenticated;
grant execute on function public.push_outdoor_order_remote() to public, anon, authenticated;

-- 2. Previous run_readonly_query body
create or replace function public.run_readonly_query(q text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
DECLARE
  result jsonb;
  trimmed text := regexp_replace(trim(q), ';\s*$', '');
BEGIN
  IF trimmed !~* '^(select|with)\s' THEN
    RAISE EXCEPTION 'only SELECT/WITH queries are allowed';
  END IF;
  IF trimmed LIKE '%;%' THEN
    RAISE EXCEPTION 'multi-statement queries are not allowed';
  END IF;
  SET LOCAL statement_timeout = '3s';
  EXECUTE format('SELECT coalesce(jsonb_agg(row_to_json(t)), ''[]''::jsonb) FROM (%s LIMIT 200) AS t', trimmed)
    INTO result;
  RETURN result;
END;
$function$;

notify pgrst, 'reload schema';
