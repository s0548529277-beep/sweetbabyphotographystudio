-- 2026-12-09: who sent an outgoing WhatsApp message, so /admin/whatsapp can mark "🤖 בוט" vs "✍️ מיכל" like the photographer site.
-- 'bot' = an automatic AI / fixed reply, 'bot_handoff' = the bot's "I passed it to Michal" sentence, 'admin' = typed or sent from /admin/whatsapp.
-- NULL for incoming messages and for everything sent before this column existed. Additive and idempotent.
alter table public.whatsapp_messages add column if not exists sent_by text;
