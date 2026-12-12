// Lead hygiene run (owner request 2026-12-12): called by the scheduler (/api/send-booking-reminders, job "leadHygiene"), NOT by the draft
// route. It does three things and NEVER throws (a Gmail or database problem is reported in the result, nothing more):
//  1. sweepClosedLeads() — removes leads (inquiry_leads / funnel_leads) of people who already moved to an order on the site;
//  2. closed by correspondence — a lead that was already sent an order / contract confirmation mail is removed too;
//  3. lead-alert mails — the individual MESSAGE of a lead notice in the studio mailbox goes to the Gmail TRASH (never a permanent
//     delete) after a mail was sent to the customer, or when her lead was handled / she closed an order. A message the customer
//     wrote herself goes only after an answer. A notice with no identified customer e-mail is never touched.
// The decisions live in lead-notice-cleanup.ts (tested); this file only reads and writes. Budget: about 25 s and 40 Gmail calls.
import {
  HANDLED_LEAD_STATUSES,
  LEAD_MAIL_CHECKED_KEY,
  LEAD_NOTICE_STATE_KEY,
  LEAD_NOTICE_TRASH_LOG_KEY,
  LEAD_WINDOW_DAYS,
  appendTrashLog,
  buildAnsweredQuery,
  buildCorrespondenceQuery,
  buildNoticeListQuery,
  decideNoticeTrash,
  isLeadNoticeSubject,
  leadStillOpen,
  markChecked,
  noticeFresh,
  parseCheckedMap,
  parseNoticeState,
  phoneInNotice,
  pruneNoticeState,
  recentlyChecked,
  safeEmailForQuery,
  type TrashLogEntry,
} from "./lead-notice-cleanup";
import { LEADS_SWEEP_LOG_KEY, appendSweepLog, emailKey, inClosedIndex, phoneKey, type SweepLogEntry } from "./lead-hygiene";
import { loadClosedContactIndex, sweepClosedLeads, type SweepResult } from "./lead-hygiene.server";
import { LEAD_SUBJECT_HEADER, effectiveSubject } from "./lead-thread";
import { customerEmailInNotice } from "./site-inquiry";
import { isOwnerTestContact } from "./lead-exclusions";
import { isOwnStudioAddress } from "./studio-addresses";

const OWNER_MAILBOX = "m0548529277@gmail.com";
const TIME_BUDGET_MS = 25_000;
const MAX_GMAIL_CALLS = 40;
/** The notice step needs room for a list call, a few reads and the trash calls; below this the correspondence step stops. */
const NOTICE_STEP_RESERVE = 22;
const MAX_LEADS_PER_RUN = 12;
const MAX_NOTICE_FETCH = 12;
const MAX_TRASH_PER_RUN = 30;
const CORRESPONDENCE_REASON = "התכתבות — נשלח אישור/חוזה";

export type LeadHygieneResult = {
  sweep: SweepResult | null;
  correspondence: { checked: number; removed: number; funnelRemoved: number };
  notices: { listed: number; fetched: number; trashed: number; archived: number };
  gmailCalls: number;
  ms: number;
  errors: string[];
};

async function adminDb(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function readSetting(db: any, key: string): Promise<string | null> {
  const { data } = await db.from("app_settings").select("value").eq("key", key).maybeSingle();
  return data?.value ?? null;
}

async function writeSetting(db: any, key: string, value: string): Promise<void> {
  await db.from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() });
}

const addrOf = (from: string): string => {
  const m = /<([^>]+)>/.exec(from || "");
  return (m ? m[1] : from || "").trim();
};

/** Every text part of a message as one string; mailto: links are kept as text so a button's address is not lost. */
function noticeText(g: typeof import("@/integrations/google/gmail.server"), payload: any): string {
  const out: string[] = [];
  const walk = (p: any) => {
    if (!p) return;
    if ((p.mimeType === "text/plain" || p.mimeType === "text/html") && p.body?.data) {
      let t = g.decodeGmailBase64Url(p.body.data);
      if (p.mimeType === "text/html") t = t.replace(/mailto:([^"'?>\s]+)/gi, " $1 ").replace(/<[^>]+>/g, " ");
      out.push(t);
    }
    for (const c of p.parts ?? []) walk(c);
  };
  walk(payload);
  return out.join("\n").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#64;/g, "@");
}

export async function runLeadHygiene(): Promise<LeadHygieneResult> {
  const start = Date.now();
  const result: LeadHygieneResult = {
    sweep: null,
    correspondence: { checked: 0, removed: 0, funnelRemoved: 0 },
    notices: { listed: 0, fetched: 0, trashed: 0, archived: 0 },
    gmailCalls: 0,
    ms: 0,
    errors: [],
  };
  const err = (where: string, e: unknown) => {
    console.error(`[SWEETBABY] lead hygiene ${where} failed`, e);
    result.errors.push(`${where}: ${String((e as any)?.message ?? e).slice(0, 120)}`);
  };
  try {
    const db = await adminDb();

    // 1. leads that already moved to an order on the site
    try {
      result.sweep = await sweepClosedLeads({ max: 200 }, db);
      if (result.sweep?.error) result.errors.push(`sweep: ${result.sweep.error}`);
    } catch (e) {
      err("sweep", e);
    }

    // Gmail (the studio mailbox m). Without it steps 2 and 3 are skipped.
    let g: typeof import("@/integrations/google/gmail.server") | null = null;
    let k = "";
    try {
      g = await import("@/integrations/google/gmail.server");
      const acc = await g.resolveGmailAccount(OWNER_MAILBOX);
      if (!acc) {
        result.errors.push("gmail: תיבת הסטודיו לא מחוברת");
        g = null;
      } else {
        k = acc.connKey;
      }
    } catch (e) {
      err("gmail", e);
      g = null;
    }
    if (!g) {
      result.ms = Date.now() - start;
      return result;
    }
    const gm = g;

    const timeLeft = () => Date.now() - start < TIME_BUDGET_MS;
    const callsLeft = () => MAX_GMAIL_CALLS - result.gmailCalls;
    const call = async <T = any>(path: string, init?: { method?: string; body?: unknown }): Promise<T | null> => {
      if (!timeLeft() || callsLeft() <= 0) return null;
      result.gmailCalls++;
      return gm.gmailApi<T>(k, path, init);
    };
    /** Message ids matching a Gmail search; null = the call failed (or no budget), [] = nothing found. */
    const listIds = async (query: string, max: number): Promise<string[] | null> => {
      const r = await call<{ messages?: Array<{ id: string }> }>(`/users/me/messages?q=${encodeURIComponent(query)}&maxResults=${max}`);
      if (!r) return null;
      return (r.messages ?? []).map((m) => m.id);
    };

    // 2. closed by correspondence (a confirmation / contract mail was sent to her)
    try {
      const now = Date.now();
      const since = new Date(now - LEAD_WINDOW_DAYS * 86_400_000).toISOString();
      const { data: leads } = await db
        .from("inquiry_leads")
        .select("id, name, phone, email, source, status, updated_at")
        .gte("updated_at", since)
        .order("updated_at", { ascending: false })
        .limit(300);
      let checkedMap = parseCheckedMap(await readSetting(db, LEAD_MAIL_CHECKED_KEY));
      const rowsByEmail = new Map<string, any[]>();
      for (const l of (leads ?? []) as any[]) {
        if (!leadStillOpen(l.status)) continue;
        const ek = emailKey(safeEmailForQuery(l.email));
        if (!ek) continue;
        if (isOwnerTestContact({ name: l.name, phone: l.phone, email: l.email })) continue;
        rowsByEmail.set(ek, [...(rowsByEmail.get(ek) ?? []), l]);
      }
      const matched = new Set<string>();
      const checkedNow: string[] = [];
      for (const [ek, rows] of rowsByEmail) {
        if (result.correspondence.checked >= MAX_LEADS_PER_RUN) break;
        if (recentlyChecked(checkedMap, ek, now)) continue;
        // keep room for the notice step
        if (!timeLeft() || callsLeft() <= NOTICE_STEP_RESERVE) break;
        const q = buildCorrespondenceQuery(rows[0].email);
        if (!q) continue;
        const ids = await listIds(q, 1);
        if (ids === null) continue; // failed: not marked, tried again next run
        result.correspondence.checked++;
        checkedNow.push(ek);
        if (ids.length > 0) matched.add(ek);
      }
      if (matched.size) {
        const nowT = Date.now();
        const log: SweepLogEntry[] = [];
        const leadIds: string[] = [];
        for (const ek of matched) {
          for (const l of rowsByEmail.get(ek) ?? []) {
            leadIds.push(l.id);
            log.push({ t: nowT, name: l.name ?? null, phone: l.phone ?? null, email: l.email ?? null, source: l.source ?? null, status: l.status ?? null, reason: CORRESPONDENCE_REASON });
          }
        }
        if (leadIds.length) {
          const { error } = await db.from("inquiry_leads").delete().in("id", leadIds);
          if (error) throw error;
          result.correspondence.removed = leadIds.length;
        }
        // the same person's funnel leads (matched by the normalised e-mail, in memory — no LIKE wildcards)
        const { data: fl } = await db.from("funnel_leads").select("id, name, phone, email, funnel, status").limit(1000);
        const funnelIds: string[] = [];
        for (const l of (fl ?? []) as any[]) {
          const ek = emailKey(l.email);
          if (!ek || !matched.has(ek)) continue;
          funnelIds.push(l.id);
          log.push({ t: nowT, name: l.name ?? null, phone: l.phone ?? null, email: l.email ?? null, source: `funnel:${l.funnel}`, status: l.status ?? null, reason: CORRESPONDENCE_REASON });
        }
        if (funnelIds.length) {
          const { error } = await db.from("funnel_leads").delete().in("id", funnelIds);
          if (error) throw error;
          result.correspondence.funnelRemoved = funnelIds.length;
        }
        if (log.length) await writeSetting(db, LEADS_SWEEP_LOG_KEY, JSON.stringify(appendSweepLog(await readSetting(db, LEADS_SWEEP_LOG_KEY), log)));
      }
      if (checkedNow.length) {
        checkedMap = markChecked(checkedMap, checkedNow, Date.now());
        await writeSetting(db, LEAD_MAIL_CHECKED_KEY, JSON.stringify(checkedMap));
      }
    } catch (e) {
      err("correspondence", e);
    }

    // 3. lead-alert mails
    try {
      const now = Date.now();
      let state = pruneNoticeState(parseNoticeState(await readSetting(db, LEAD_NOTICE_STATE_KEY)), now);
      const ids = await listIds(buildNoticeListQuery(), 60);
      if (ids === null) {
        result.errors.push("notices: חיפוש ההתראות ב-Gmail נכשל");
      } else {
        result.notices.listed = ids.length;
        const todo = ids.filter((id) => !noticeFresh(state, id, now)).slice(0, MAX_NOTICE_FETCH);
        // Database facts, read once and only when there is something to judge.
        type Facts = { byEmail: Map<string, string>; byPhone: Map<string, string>; closed: Awaited<ReturnType<typeof loadClosedContactIndex>> };
        let factsP: Promise<Facts> | null = null;
        const getFacts = (): Promise<Facts> => {
          factsP ??= (async () => {
            const byEmail = new Map<string, string>();
            const byPhone = new Map<string, string>();
            const { data } = await db.from("inquiry_leads").select("email, phone, status").in("status", [...HANDLED_LEAD_STATUSES]).limit(1000);
            for (const l of (data ?? []) as any[]) {
              const ek = emailKey(l.email);
              const pk = phoneKey(l.phone);
              if (ek) byEmail.set(ek, l.status);
              if (pk) byPhone.set(pk, l.status);
            }
            return { byEmail, byPhone, closed: await loadClosedContactIndex(db) };
          })();
          return factsP;
        };
        // Answer checks per e-mail: answered after X means answered for every notice at or before X; not answered after X means
        // not answered for every notice at or after X.
        const answeredFrom = new Map<string, number>();
        const unansweredFrom = new Map<string, number>();
        const answeredAfter = async (email: string, noticeMs: number): Promise<boolean | null> => {
          const ek = emailKey(email)!;
          const a = answeredFrom.get(ek);
          if (a !== undefined && noticeMs <= a) return true;
          const u = unansweredFrom.get(ek);
          if (u !== undefined && noticeMs >= u) return false;
          const q = buildAnsweredQuery(email, noticeMs);
          if (!q) return false;
          const found = await listIds(q, 1);
          if (found === null) return null;
          if (found.length) answeredFrom.set(ek, Math.max(noticeMs, answeredFrom.get(ek) ?? 0));
          else unansweredFrom.set(ek, Math.min(noticeMs, unansweredFrom.get(ek) ?? Infinity));
          return found.length > 0;
        };

        const trashLog: TrashLogEntry[] = [];
        let trashUnsupported = false;
        const removeMessage = async (id: string): Promise<"trash" | "archive" | null> => {
          if (!trashUnsupported) {
            const t = await call(`/users/me/messages/${id}/trash`, { method: "POST" });
            if (t) return "trash";
          }
          // The trash call was refused: take the message out of the inbox instead (nothing is lost).
          const a = await call(`/users/me/messages/${id}/modify`, { method: "POST", body: { removeLabelIds: ["INBOX"] } });
          if (a) {
            trashUnsupported = true;
            return "archive";
          }
          return null;
        };

        for (const id of todo) {
          if (!timeLeft() || callsLeft() < 2) break;
          if (result.notices.trashed + result.notices.archived >= MAX_TRASH_PER_RUN) break;
          const m = await call<any>(`/users/me/messages/${id}?format=full`);
          if (!m) continue; // not read: tried again next run
          result.notices.fetched++;
          const h = m.payload?.headers;
          const rawSubject = gm.gmailHeaderValue(h, "Subject") || "";
          const subject = effectiveSubject(rawSubject, gm.gmailHeaderValue(h, LEAD_SUBJECT_HEADER));
          const fromOk = isOwnStudioAddress(addrOf(gm.gmailHeaderValue(h, "From")));
          const labels: string[] = m.labelIds ?? [];
          if (!fromOk || labels.includes("TRASH") || !isLeadNoticeSubject(subject)) {
            state[id] = { t: now, email: null };
            continue;
          }
          const text = noticeText(gm, m.payload);
          const email = customerEmailInNotice(text);
          if (!email || !safeEmailForQuery(email)) {
            state[id] = { t: now, email: null };
            continue;
          }
          const phone = phoneInNotice(text);
          const noticeMs = Number(m.internalDate) || 0;

          const facts = await getFacts();
          const ek = emailKey(email);
          const pk = phoneKey(phone);
          const input = {
            subject,
            customerEmail: email,
            answeredAfterNotice: false,
            leadStatus: (ek && facts.byEmail.get(ek)) || (pk && facts.byPhone.get(pk)) || null,
            inClosedIndex: inClosedIndex(facts.closed, phone, email),
          };
          let decision = decideNoticeTrash(input);
          if (!decision.trash && noticeMs > 0) {
            // Only now spend a Gmail call: was she written to after this notice?
            if (callsLeft() < 3) break;
            const answered = await answeredAfter(email, noticeMs);
            if (answered === null) continue; // the check failed: tried again next run
            if (answered) decision = decideNoticeTrash({ ...input, answeredAfterNotice: true });
          }
          if (!decision.trash) {
            state[id] = { t: now, email };
            continue;
          }
          const how = await removeMessage(id);
          if (!how) {
            result.errors.push("notices: לא ניתן היה להסיר הודעה");
            break;
          }
          if (how === "trash") result.notices.trashed++;
          else result.notices.archived++;
          trashLog.push({ t: Date.now(), subject: subject.slice(0, 120), email, reason: decision.reason, how });
        }

        if (trashLog.length) await writeSetting(db, LEAD_NOTICE_TRASH_LOG_KEY, JSON.stringify(appendTrashLog(await readSetting(db, LEAD_NOTICE_TRASH_LOG_KEY), trashLog)));
        await writeSetting(db, LEAD_NOTICE_STATE_KEY, JSON.stringify(state));
      }
    } catch (e) {
      err("notices", e);
    }
  } catch (e) {
    err("run", e);
  }
  result.ms = Date.now() - start;
  return result;
}
