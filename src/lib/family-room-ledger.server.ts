/**
 * Reads Claude's "סיכום קביעת חדר סטודיו" mails (sent from Michal's mailbox to itself after the scheduled Yaner task books the
 * family room) and keeps the ROOM-STATUS lines in the family-room ledger (`app_settings.family_room_ledger`).
 * Display only: this job never sends a mail and never changes a booking. Contract: docs/family-room-status-mail.md.
 * Called from `runAllJobs` (api.send-booking-reminders.ts, every 15 minutes).
 */
import {
  FAMILY_ROOM_LEDGER_KEY,
  ROOM_MAIL_SUBJECT,
  applyMail,
  htmlToLines,
  looksLikeRoomStatusMail,
  parseLedger,
  parseRoomStatusMail,
  pruneLedger,
} from "./family-room-ledger";
import { israelClock } from "./family-room-status";

export type FamilyRoomLedgerRun = {
  ran: boolean;
  reason?: string;
  /** mails read in this run */
  mails: number;
  /** ROOM-STATUS lines stored */
  entries: number;
  /** lines / mails that could not be used (also saved in the ledger for the admin) */
  issues: number;
  errors: string[];
};

const MAX_NEW_MAILS_PER_RUN = 10;
const SEARCH =
  `from:me newer_than:14d (subject:"${ROOM_MAIL_SUBJECT}" OR "ROOM-STATUS")`;

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };

/** Every text body of the message (text/plain as is, text/html turned into lines), best candidate first. */
function bodyCandidates(payload: Part | undefined, decode: (data: string) => string): string[] {
  const plain: string[] = [];
  const html: string[] = [];
  const walk = (p: Part | undefined) => {
    if (!p) return;
    if (p.body?.data && p.mimeType === "text/plain") plain.push(decode(p.body.data));
    else if (p.body?.data && p.mimeType === "text/html") html.push(htmlToLines(decode(p.body.data)));
    for (const child of p.parts ?? []) walk(child);
  };
  walk(payload);
  return [...plain, ...html];
}

export async function runFamilyRoomLedgerSync(): Promise<FamilyRoomLedgerRun> {
  const out: FamilyRoomLedgerRun = { ran: false, mails: 0, entries: 0, issues: 0, errors: [] };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const g = await import("@/integrations/google/gmail.server");
  const acc = (await g.resolveGmailAccount("m0548529277@gmail.com")) ?? (await g.resolveGmailAccount());
  if (!acc) return { ...out, reason: "no_gmail" };
  out.ran = true;

  const { data: row } = await db.from("app_settings").select("value").eq("key", FAMILY_ROOM_LEDGER_KEY).maybeSingle();
  let ledger = parseLedger(row?.value ?? null);
  const seen = new Set(ledger.seen);

  const list = await g.gmailApi<{ messages?: Array<{ id: string }> }>(
    acc.connKey,
    `/users/me/messages?maxResults=25&q=${encodeURIComponent(SEARCH)}`,
  );
  const fresh = (list?.messages ?? []).filter((m) => !seen.has(m.id)).slice(0, MAX_NEW_MAILS_PER_RUN);
  if (fresh.length === 0) {
    // Still tidy up old entries once in a while (cheap, no write when nothing changes).
    const pruned = pruneLedger(ledger, israelClock().date);
    if (Object.keys(pruned.entries).length !== Object.keys(ledger.entries).length) {
      await db.from("app_settings").upsert({ key: FAMILY_ROOM_LEDGER_KEY, value: JSON.stringify({ ...pruned, updatedAt: new Date().toISOString() }), updated_at: new Date().toISOString() });
    }
    return out;
  }

  type Read = { id: string; at: number; subject: string; sent: boolean; texts: string[] };
  const reads: Read[] = [];
  for (const m of fresh) {
    try {
      const full = await g.gmailApi<any>(acc.connKey, `/users/me/messages/${m.id}?format=full`);
      if (!full) continue;
      reads.push({
        id: m.id,
        at: Number(full.internalDate) || Date.now(),
        subject: g.gmailHeaderValue(full.payload?.headers, "Subject") || "",
        // Only mail the mailbox itself sent: a mail from anybody else never feeds the ledger.
        sent: Array.isArray(full.labelIds) && full.labelIds.includes("SENT"),
        texts: bodyCandidates(full.payload, g.decodeGmailBase64Url),
      });
    } catch (e) {
      out.errors.push(`read ${m.id.slice(0, 8)}: ${String((e as any)?.message ?? e).slice(0, 80)}`);
    }
  }
  reads.sort((a, b) => a.at - b.at);

  for (const r of reads) {
    out.mails++;
    const at = new Date(r.at).toISOString();
    if (!r.sent) {
      ledger = applyMail(ledger, { id: r.id, at }, []);
      continue;
    }
    // The candidate that carries the ROOM-STATUS lines (plain text first, then the HTML turned into lines).
    const text = r.texts.find((t) => looksLikeRoomStatusMail("", t)) ?? r.texts.join("\n");
    const parsed = parseRoomStatusMail(text);
    if (parsed.found === 0) {
      // Not a status mail at all (the words just matched the search): nothing changes. A mail with the contract subject and no line is reported.
      const issues = looksLikeRoomStatusMail(r.subject, "") ? ["מייל סיכום בלי שורות ROOM-STATUS"] : [];
      ledger = applyMail(ledger, { id: r.id, at, issues }, []);
      out.issues += issues.length;
      continue;
    }
    ledger = applyMail(ledger, { id: r.id, at, issues: parsed.issues }, parsed.entries);
    out.entries += parsed.entries.length;
    out.issues += parsed.issues.length;
  }

  const saved = pruneLedger(ledger, israelClock().date);
  await db
    .from("app_settings")
    .upsert({ key: FAMILY_ROOM_LEDGER_KEY, value: JSON.stringify({ ...saved, updatedAt: new Date().toISOString() }), updated_at: new Date().toISOString() });
  return out;
}
