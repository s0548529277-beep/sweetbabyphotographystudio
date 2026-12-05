-- 0055_security_lockdown.sql  (2026-12-05)
-- Closes the old Lovable security findings about credit / passes / visits / the read-only SQL runner.
-- Idempotent. Applied live via query_database; NOT in the drizzle journal (same as 0046-0054).
--
-- WHY: these SECURITY DEFINER functions were executable by `anon` and `authenticated`, so anyone holding the
-- public (publishable) key could call them straight over the REST API and add / spend / restore credit,
-- change pass balances, or run SQL through run_readonly_query. Every caller in src/ uses supabaseAdmin
-- (service_role) after its own admin / owner checks, so only service_role keeps EXECUTE.
-- Left open on purpose (client-facing, input-capped, no private data): save_booking_draft, complete_booking_draft,
-- log_catalog_search_miss. Left open on purpose (shared-secret gated, called by the photographer site):
-- apply_remote_outdoor_order, upsert_lead_from_assistant.
-- ROLLBACK: .lovable/security-lockdown-2026-12-05-rollback.sql

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.adjust_loyalty_credit(uuid, numeric, text)',
    'public.spend_loyalty_credit(uuid, numeric)',
    'public.adjust_subscription_pass_entries(uuid, integer)',
    'public.redeem_subscription_pass_entry(uuid, date)',
    'public.run_readonly_query(text)',
    'public.count_item_reservations(uuid, date, date)',
    'public.push_newborn_order_to_photographer()',
    'public.push_outdoor_order_remote()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- run_readonly_query: even for service_role callers (the admin bot), make it read-only at the transaction level
-- and refuse the system schemas / functions that could read secrets or files.
create or replace function public.run_readonly_query(q text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  result jsonb;
  trimmed text := regexp_replace(trim(q), ';\s*$', '');
begin
  if trimmed !~* '^(select|with)\s' then
    raise exception 'only SELECT/WITH queries are allowed';
  end if;
  if trimmed like '%;%' then
    raise exception 'multi-statement queries are not allowed';
  end if;
  if trimmed ~* '\y(auth|vault|storage|extensions|net|cron|supabase_functions|pg_toast)\s*\.' then
    raise exception 'this schema cannot be queried here';
  end if;
  if trimmed ~* '\y(pg_authid|pg_shadow|pg_read_file|pg_read_binary_file|pg_ls_dir|pg_stat_file|lo_import|lo_export|dblink|set_config|pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_sleep|pg_advisory_lock|nextval|setval)\y' then
    raise exception 'this function cannot be used here';
  end if;
  if trimmed ~* '\y(insert|update|delete|merge|truncate|drop|alter|create|grant|revoke|copy|call|vacuum|reindex|cluster|refresh|listen|notify|prepare|execute|discard)\y\s+(into|from|table|only|set|function|role|schema|index|view|or|if|to|on|all|\()' then
    raise exception 'data-changing statements are not allowed';
  end if;
  set local transaction_read_only = on;
  set local statement_timeout = '3s';
  execute format('SELECT coalesce(jsonb_agg(row_to_json(t)), ''[]''::jsonb) FROM (%s LIMIT 200) AS t', trimmed)
    into result;
  return result;
end;
$function$;

revoke all on function public.run_readonly_query(text) from public, anon, authenticated;
grant execute on function public.run_readonly_query(text) to service_role;

notify pgrst, 'reload schema';
