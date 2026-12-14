// Pure helpers for the WhatsApp inbox summary (admin home card, sidebar badge) and for the "who sent it" marks.
// No I/O, so the rules are tested in whatsapp-inbox.test.ts.
import { cleanName, formatPhoneLocal, phoneKey } from "./whatsapp-names";

export type WhatsAppSummaryRow = {
  phone: string;
  contact_name: string | null;
  direction: "in" | "out" | string;
  body: string | null;
  media_type: string | null;
  media_filename?: string | null;
  media_mime?: string | null;
  /** Saved transcript / description of an incoming file; its first words follow the label in lists. */
  media_summary?: string | null;
  sent_by?: string | null;
  status: string;
  created_at: string;
};

/** Who wrote an outgoing message: the bot, the bot's hand-over sentence, Michal, or unknown (old rows sent before the mark existed). */
export type SenderKind = "customer" | "bot" | "bot_handoff" | "admin" | "unknown";

export function senderKind(row: { direction: string; sent_by?: string | null }): SenderKind {
  if (row.direction !== "out") return "customer";
  const by = row.sent_by ?? "";
  if (by === "bot_handoff") return "bot_handoff";
  if (/^bot/.test(by)) return "bot";
  // "admin_template" = a template sent from the admin screen (confirmation / reminder): Michal's message, but it does not count as her answering a customer.
  if (by === "admin" || by === "admin_template") return "admin";
  return "unknown";
}

/** One-line description of a message for lists: a media label or the text, with a robot in front of bot messages. */
export function previewOfMessage(
  row: Pick<WhatsAppSummaryRow, "direction" | "body" | "media_type" | "media_filename" | "media_mime" | "sent_by"> & { media_summary?: string | null },
): string {
  const who = senderKind(row);
  // The bot's messages themselves start with 🤖 now (marked for the customer), so no second robot is added in front.
  const prefix = (who === "bot" || who === "bot_handoff") && !(row.body ?? "").startsWith("🤖") ? "🤖 " : "";
  if (row.media_type) {
    const label =
      row.media_type === "image"
        ? row.media_mime === "image/webp"
          ? "🙂 מדבקה"
          : "📷 תמונה"
        : row.media_type === "video"
          ? "🎥 סרטון"
          : row.media_type === "audio"
            ? "🎤 הקלטה"
            : `📎 ${row.media_filename || "קובץ"}`;
    const saved = (row.media_summary ?? "").replace(/\s+/g, " ").trim();
    const hint = !row.body && saved ? ` · ${saved.length > 70 ? `${saved.slice(0, 69)}…` : saved}` : "";
    return prefix + label + (row.body ? ` · ${row.body}` : hint);
  }
  return prefix + (row.body ?? "");
}

/** Who answered last in a conversation: nobody yet ("waiting"), the bot, or a person. */
export type InboxState = "waiting" | "bot" | "admin";

export type InboxItem = {
  phone: string;
  /** The person's name when known (WhatsApp name or a saved customer record), else the number in local format. */
  name: string;
  /** True when `name` is a real name (so the screen also shows the number next to it). */
  hasName: boolean;
  /** The number in local format (052-397-5659). */
  phoneLabel: string;
  preview: string;
  at: string;
  state: InboxState;
  failed: boolean;
};

/** One message a customer sent (not a conversation): used for the desktop alert "a new message arrived". */
export type IncomingAlertItem = {
  phone: string;
  name: string;
  phoneLabel: string;
  preview: string;
  at: string;
};

export type InboxSummary = {
  /** The newest messages CUSTOMERS sent (up to 5, newest first, last 3 days), even when the bot or Michal already answered them. */
  incoming: IncomingAlertItem[];
  /** Conversations whose newest message is from the customer and nobody answered yet. */
  waiting: number;
  /** Conversations whose newest message is an outgoing one that failed (last 3 days). */
  failed: number;
  items: InboxItem[];
};

const THREE_DAYS = 3 * 24 * 3600 * 1000;

/**
 * `rows` newest first (as the query returns them). One item per phone, taken from its newest message; a conversation is
 * listed when its newest message is from the last 3 days. Waiting ones come first, then the bot / admin answered ones.
 */
export function summarizeWhatsAppInbox(
  rows: WhatsAppSummaryRow[],
  now = Date.now(),
  maxItems = 8,
  /** phone-key (last 9 digits) -> name, from the messages and the saved customer records; optional. */
  displayNames?: Map<string, string>,
): InboxSummary {
  const incoming: IncomingAlertItem[] = [];
  for (const r of rows) {
    if (incoming.length >= 5) break;
    if (r.phone === "unknown" || r.direction !== "in") continue;
    // Meta's own setup-guidance messages arrive as a "customer" called WhatsApp Business: not a person writing to Michal
    if ((r.contact_name ?? "").trim().toLowerCase() === "whatsapp business") continue;
    if (now - new Date(r.created_at).getTime() > THREE_DAYS) continue;
    const nm = displayNames?.get(phoneKey(r.phone)) || cleanName(r.contact_name);
    const label = formatPhoneLocal(r.phone);
    incoming.push({ phone: r.phone, name: nm || label, phoneLabel: label, preview: previewOfMessage(r), at: r.created_at });
  }
  const seen = new Set<string>();
  const items: InboxItem[] = [];
  let waiting = 0;
  let failed = 0;
  for (const r of rows) {
    // "unknown" = a delivery-status marker row (the status callback arrived before the sent message was saved), not a conversation
    if (r.phone === "unknown") continue;
    if (seen.has(r.phone)) continue;
    seen.add(r.phone);
    const age = now - new Date(r.created_at).getTime();
    if (age > THREE_DAYS) continue;
    const isFailed = r.direction === "out" && r.status === "failed";
    const kind = senderKind(r);
    const state: InboxState = kind === "customer" ? "waiting" : kind === "bot" || kind === "bot_handoff" ? "bot" : "admin";
    if (state === "waiting") waiting++;
    if (isFailed) failed++;
    const realName = displayNames?.get(phoneKey(r.phone)) || cleanName(r.contact_name);
    const phoneLabel = formatPhoneLocal(r.phone);
    items.push({
      phone: r.phone,
      name: realName || phoneLabel,
      hasName: !!realName,
      phoneLabel,
      preview: previewOfMessage(r),
      at: r.created_at,
      state,
      failed: isFailed,
    });
  }
  const rank = (i: InboxItem) => (i.state === "waiting" ? 0 : i.failed ? 1 : 2);
  items.sort((a, b) => rank(a) - rank(b) || +new Date(b.at) - +new Date(a.at));
  return { incoming, waiting, failed, items: items.slice(0, maxItems) };
}
