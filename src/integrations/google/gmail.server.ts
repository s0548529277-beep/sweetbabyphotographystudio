// Server-only: sends mail from the studio's own Gmail account
// (m0548529277@gmail.com) through the linked Lovable connector gateway.
// The gateway refreshes the Google OAuth token automatically, so no
// refresh-token maintenance is needed here.

import { applyStoredEmailDesign } from "@/lib/email-design.server";
import { LEAD_SUBJECT_HEADER, encodeLeadSubject, isThreadedLeadSubject, leadThreadSubject, withLeadTitle } from "@/lib/lead-thread";
import { SITE_MAIL_LABELS, classifySiteMail, type SiteMailKind } from "@/lib/mail-labels";
import { isSilentLeadNotice } from "@/lib/site-inquiry";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function encodeHeader(value: string): string {
  // RFC 2047: plain ASCII stays as is; anything else is split into encoded-words of at most 45 UTF-8 bytes
  // (never in the middle of a character) joined by header folding, so long Hebrew subjects/names are not shown raw.
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  const enc = new TextEncoder();
  const words: string[] = [];
  let cur: number[] = [];
  const flush = () => {
    if (!cur.length) return;
    let bin = "";
    for (const b of cur) bin += String.fromCharCode(b);
    words.push(`=?UTF-8?B?${btoa(bin)}?=`);
    cur = [];
  };
  for (const ch of Array.from(value)) {
    const bytes = Array.from(enc.encode(ch));
    if (cur.length + bytes.length > 45) flush();
    cur.push(...bytes);
  }
  flush();
  return words.join("\r\n ");
}

/** Address header (To/Cc): ONLY the bare e-mail address is written — the display name of "Name <addr>" is dropped on purpose.
 *  A display name is not needed, and a Hebrew one showed as mojibake ("×”×“×¡") in the "To" line of Gmail drafts
 *  (owner asked to remove it, 2026-11-28). The From name is a separate header and is not affected. */
export function encodeAddressList(value: string): string {
  return String(value ?? "")
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((part) => {
      const t = part.trim();
      const m = t.match(/<([^>]+)>\s*$/);
      return (m ? m[1] : t).trim();
    })
    .filter(Boolean)
    .join(", ");
}

function chunk76(b64: string): string {
  return b64.replace(/(.{76})/g, "$1\r\n");
}

/** An attachment to include on an outgoing email. base64Data is raw base64 (no data: prefix). */
export type GmailAttachment = {
  filename: string;
  contentType: string;
  base64Data: string;
};

export type GmailMessage = {
  to: string;
  subject: string;
  html: string;
  /** Optional hand-written plain-text twin; when missing it is derived from the HTML. */
  text?: string;
  fromName?: string;
  attachments?: GmailAttachment[];
  /** Reply inside an existing Gmail thread (send threadId + the Message-ID of the previous mail in `inReplyTo`). */
  threadId?: string;
  inReplyTo?: string;
  /** Our own Message-ID for this mail (so the next mail can reply to it). */
  messageId?: string;
  /** Set by the sender for a threaded lead notice: its original subject (see lib/lead-thread). */
  leadSubject?: string;
};

/** Plain-text twin of an HTML mail (HTML-only mails are a spam signal). */
function htmlToPlainText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const t = label.replace(/<[^>]+>/g, "").trim();
      return /^(https?:|mailto:)/i.test(href) && t && t !== href ? `${t} (${href})` : t || href;
    })
    .replace(/<br\s*\/?>|<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function b64Body(text: string): string {
  const b = chunk76(toBase64Url(new TextEncoder().encode(text)).replace(/-/g, "+").replace(/_/g, "/"));
  return b + "=".repeat((4 - (b.replace(/\r\n/g, "").length % 4)) % 4);
}

/** A subject line cannot hold the colourful heart image, so the pink 💗 emoji is dropped from it (owner request 2026-11-07). */
function stripPinkHearts(subject: string): string {
  return subject.replace(/\s*💗\s*/g, " ").replace(/\s{2,}/g, " ").trim();
}

function buildMime({ to, subject, html, text, fromName = "Sweetbaby", attachments = [], inReplyTo, messageId, leadSubject }: GmailMessage): string {
  const headers = [
    `From: ${encodeHeader(fromName)} <m0548529277@gmail.com>`,
    `To: ${encodeAddressList(to)}`,
    `Subject: ${encodeHeader(stripPinkHearts(subject))}`,
    ...(messageId ? [`Message-ID: ${messageId}`] : []),
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`] : []),
    ...(leadSubject ? [`${LEAD_SUBJECT_HEADER}: ${encodeLeadSubject(leadSubject)}`] : []),
    "MIME-Version: 1.0",
  ];

  // multipart/alternative: plain text + HTML (better deliverability than HTML only).
  const altBoundary = `sweetbaby_alt_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const alt = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64Body(text?.trim() ? text : htmlToPlainText(html)),
    "",
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64Body(html),
    "",
    `--${altBoundary}--`,
  ];

  if (attachments.length === 0) {
    return [...headers, `Content-Type: multipart/alternative; boundary="${altBoundary}"`, "", ...alt].join("\r\n");
  }

  const boundary = `sweetbaby_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const parts: string[] = [
    `--${boundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    "",
    ...alt,
    "",
  ];

  for (const att of attachments) {
    const padded = att.base64Data + "=".repeat((4 - (att.base64Data.length % 4)) % 4);
    parts.push(
      `--${boundary}`,
      `Content-Type: ${att.contentType}; name="${att.filename}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${att.filename}"`,
      "",
      chunk76(padded),
      "",
    );
  }
  parts.push(`--${boundary}--`);

  return [...headers, `Content-Type: multipart/mixed; boundary="${boundary}"`, "", ...parts].join("\r\n");
}

/**
 * Sends one HTML email (optionally with file attachments) via the studio's
 * Gmail account. Returns true on success; logs and returns false on failure
 * (never throws, so a mail problem can't break an order/booking).
 */
export async function sendGmail(message: GmailMessage): Promise<boolean> {
  return (await sendGmailDetailed(message)).ok;
}

/** Same as sendGmail, but also returns the Gmail threadId of the sent mail (for replying in the same thread later). */
export async function sendGmailDetailed(message: GmailMessage): Promise<{ ok: boolean; threadId?: string; id?: string }> {
  const lovableKey = process.env.LOVABLE_API_KEY;
  // The sender is the owner's m0548529277 account (2026-11-17): use ITS linked connection when one exists,
  // otherwise fall back to the default connection (Gmail then rewrites From to that account).
  let connKey = process.env.GOOGLE_MAIL_API_KEY;
  try {
    const m = (await listGmailAccounts()).find((a) => a.email === "m0548529277@gmail.com");
    if (m) connKey = m.connKey;
  } catch {
    // keep the default connection
  }
  if (!lovableKey || !connKey) {
    console.error("[SWEETBABY] gmail skipped — missing LOVABLE_API_KEY/GOOGLE_MAIL_API_KEY");
    return { ok: false };
  }

  let outgoing: GmailMessage = { ...message, html: await applyStoredEmailDesign(message.html, message.subject) };
  // Automatic lead notices to Michal go into one thread per day (the labels below still use the original subject).
  // Owner, 2026-11-26: only the "visitor stayed on the site" alerts are threaded — ONE thread per month; all other lead notices are separate mails.
  if (message.to.trim().toLowerCase() === "m0548529277@gmail.com" && /(?:ליד חם|חזרה לאתר)\s*:/.test(message.subject)) {
    const subject = `🔥 מבקרות באתר — ${new Date().toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem", month: "long", year: "numeric" })}`;
    outgoing = {
      ...outgoing,
      ...(await findLeadThread(connKey, subject)),
      subject,
      leadSubject: message.subject,
      html: withLeadTitle(outgoing.html, message.subject),
    };
  }
  const mime = buildMime(outgoing);
  const raw = toBase64Url(new TextEncoder().encode(mime));

  // Lead notices with the customer's e-mail inside are the draft assistant's input: store them in Gmail WITHOUT the inbox (no mail,
  // no notification) while the option "lead_notice_silent" is on. Any failure falls through to the normal send below.
  try {
    if (
      !message.attachments?.length &&
      isSilentLeadNotice(message.to, message.subject, htmlToPlainText(message.html)) &&
      (await (await import("@/lib/site-options.server")).isSiteOptionOn("lead_notice_silent"))
    ) {
      const stored = await storeNoticeSilently(lovableKey, connKey, outgoing);
      if (stored) {
        try {
          if (stored.id) await labelSiteMailMessage(connKey, stored.id, message.subject);
        } catch (e) {
          console.error("[SWEETBABY] silent notice label failed", e);
        }
        return { ok: true, threadId: stored.threadId, id: stored.id };
      }
    }
  } catch (e) {
    console.error("[SWEETBABY] silent notice failed, sending it normally", e);
  }

  try {
    const res = await fetch(`${GATEWAY_URL}/users/me/messages/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": connKey,
      },
      body: JSON.stringify(outgoing.threadId ? { raw, threadId: outgoing.threadId } : { raw }),
    });
    if (!res.ok) {
      console.error("[SWEETBABY] gmail send error", message.to, res.status, await res.text());
      return { ok: false };
    }
    let threadId: string | undefined;
    let id: string | undefined;
    try {
      const j = (await res.json()) as any;
      threadId = j?.threadId;
      id = j?.id;
    } catch {
      // response body not needed for a plain send
    }
    // Sort the mail into its type label (studio order / props order / lead kinds). Best effort: never fails the send.
    if (id) {
      try {
        await labelSiteMailMessage(connKey, id, message.subject);
      } catch (e) {
        console.error("[SWEETBABY] site mail label failed", e);
      }
    }
    return { ok: true, threadId, id };
  } catch (e) {
    console.error("[SWEETBABY] gmail send failed", message.to, e);
    return { ok: false };
  }
}

/**
 * Puts the mail into the mailbox with Gmail's messages.insert: no INBOX, no UNREAD, nothing is sent over SMTP, so nothing arrives
 * and nothing notifies. Returns null on any failure (the caller then sends the mail the normal way).
 */
async function storeNoticeSilently(
  lovableKey: string,
  connKey: string,
  message: GmailMessage,
): Promise<{ id?: string; threadId?: string } | null> {
  const withId: GmailMessage = { ...message, messageId: message.messageId ?? `<notice-${crypto.randomUUID()}@sweetbabyphoto.shop>` };
  const mime = `Date: ${new Date().toUTCString().replace("GMT", "+0000")}\r\n${buildMime(withId)}`;
  const res = await fetch(`${GATEWAY_URL}/users/me/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": connKey },
    body: JSON.stringify({ raw: toBase64Url(new TextEncoder().encode(mime)) }),
  });
  if (!res.ok) {
    console.error("[SWEETBABY] silent notice insert error", res.status, await res.text());
    return null;
  }
  const j = (await res.json().catch(() => null)) as any;
  return j?.id ? { id: j.id, threadId: j.threadId } : null;
}

/** Today's lead thread (and the Message-ID to reply to). Empty = none yet, or Gmail did not answer: a new thread starts. */
async function findLeadThread(connKey: string, subject: string): Promise<{ threadId?: string; inReplyTo?: string }> {
  try {
    const q = encodeURIComponent(`from:me newer_than:35d subject:"${subject.replace(/^\S+\s/, "")}"`);
    const list = await gmailApi<{ messages?: Array<{ id: string }> }>(connKey, `/users/me/messages?maxResults=5&q=${q}`);
    for (const { id } of list?.messages ?? []) {
      const m = await gmailApi<any>(connKey, `/users/me/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=Message-ID&metadataHeaders=Message-Id`);
      const h = m?.payload?.headers;
      const inReplyTo = gmailHeaderValue(h, "Message-ID") || gmailHeaderValue(h, "Message-Id");
      if (m?.threadId && inReplyTo && gmailHeaderValue(h, "Subject") === subject) return { threadId: m.threadId, inReplyTo };
    }
  } catch (e) {
    console.error("[SWEETBABY] lead thread lookup failed", e);
  }
  return {};
}

// ---------------------------------------------------------------------------------------------------------------------
// Type labels for the mail the sites send (owner request 2026-11-19): see `src/lib/mail-labels.ts` for the types.
// Gmail filters cannot be created through the connector, so the site labels its own mail when it sends it, and the
// draft assistant labels the notices the photographer site mails into the same mailbox.
// ---------------------------------------------------------------------------------------------------------------------

const SITE_LABEL_CACHE_MS = 10 * 60 * 1000;
const siteLabelCache = new Map<string, { at: number; ids: Partial<Record<SiteMailKind, string>> }>();

/** Label ids of the site-mail type labels for one linked account (creates missing ones; cached for 10 minutes). */
export async function siteMailLabelIds(connKey: string): Promise<Partial<Record<SiteMailKind, string>>> {
  const cached = siteLabelCache.get(connKey);
  if (cached && Date.now() - cached.at < SITE_LABEL_CACHE_MS) return cached.ids;

  const list = await gmailApi<{ labels?: Array<{ id: string; name: string }> }>(connKey, "/users/me/labels");
  if (!list) return cached?.ids ?? {};
  const byName = new Map((list.labels ?? []).map((l) => [l.name, l.id]));
  const ids: Partial<Record<SiteMailKind, string>> = {};
  for (const kind of Object.keys(SITE_MAIL_LABELS) as SiteMailKind[]) {
    const def = SITE_MAIL_LABELS[kind];
    let id = byName.get(def.name);
    if (!id) {
      const base = { name: def.name, labelListVisibility: "labelShow", messageListVisibility: "show" };
      const made =
        (await gmailApi<{ id: string }>(connKey, "/users/me/labels", {
          method: "POST",
          body: { ...base, color: { backgroundColor: def.background, textColor: def.text } },
        })) ?? (await gmailApi<{ id: string }>(connKey, "/users/me/labels", { method: "POST", body: base }));
      id = made?.id;
    }
    if (id) ids[kind] = id;
  }
  siteLabelCache.set(connKey, { at: Date.now(), ids });
  return ids;
}

/** Adds the type label that matches the subject to one message. Returns the kind that was applied (null = none / failed). */
export async function labelSiteMailMessage(connKey: string, messageId: string, subject: string): Promise<SiteMailKind | null> {
  const kind = classifySiteMail(subject);
  if (!kind) return null;
  const labelId = (await siteMailLabelIds(connKey))[kind];
  if (!labelId) return null;
  const done = await gmailApi(connKey, `/users/me/messages/${messageId}/modify`, { method: "POST", body: { addLabelIds: [labelId] } });
  return done ? kind : null;
}

/** Adds the type label that matches the subject to a whole thread, unless one of its messages already carries it. */
export async function labelSiteMailThread(
  connKey: string,
  threadId: string,
  subject: string,
  existingLabelIds: string[] = [],
): Promise<SiteMailKind | null> {
  const kind = classifySiteMail(subject);
  if (!kind) return null;
  const labelId = (await siteMailLabelIds(connKey))[kind];
  if (!labelId || existingLabelIds.includes(labelId)) return kind;
  const done = await gmailApi(connKey, `/users/me/threads/${threadId}/modify`, { method: "POST", body: { addLabelIds: [labelId] } });
  return done ? kind : null;
}

function requiredGmailKeys(connKeyOverride?: string): { lovableKey: string; connKey: string } | null {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const connKey = connKeyOverride || process.env.GOOGLE_MAIL_API_KEY;
  if (!lovableKey || !connKey) return null;
  return { lovableKey, connKey };
}

function gmailAuthHeaders(keys: { lovableKey: string; connKey: string }): Record<string, string> {
  return { Authorization: `Bearer ${keys.lovableKey}`, "X-Connection-Api-Key": keys.connKey };
}

function decodeGmailBase64Url(data: string): string {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  return Buffer.from(padded, "base64").toString("utf-8");
}

function gmailHeaderValue(headers: Array<{ name: string; value: string }> | undefined, name: string): string {
  return headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

/** Walks a Gmail message payload for the best plain-text body it can find — text/plain preferred, text/html (tags stripped) as a fallback. Recurses into multipart/* parts. */
function extractGmailPlainText(payload: any): string {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body?.data) return decodeGmailBase64Url(payload.body.data);
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      if (part.mimeType === "text/plain" && part.body?.data) return decodeGmailBase64Url(part.body.data);
    }
    for (const part of payload.parts) {
      const nested = extractGmailPlainText(part);
      if (nested) return nested;
    }
  }
  if (payload.mimeType === "text/html" && payload.body?.data) {
    return decodeGmailBase64Url(payload.body.data)
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

export type GmailSearchResult = {
  from: string;
  subject: string;
  date: string;
  snippet: string;
};

export type GmailSummary = {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
};

/**
 * Searches the studio's Gmail inbox for correspondence with one specific
 * email address (matches "from:" or "to:" that address only) and returns
 * lightweight metadata — sender, subject, date, snippet — never the full
 * message body. The query is always built server-side from a single email
 * address, never from free text, specifically so a caller can't use this to
 * fish for other people's correspondence (e.g. by name, phone number, or
 * keyword) — see search_email in voice-chat.server.ts, its only caller.
 * For an admin-trusted, free-text search see searchGmail below instead.
 */
export async function searchGmailByEmail(email: string, maxResults = 5): Promise<GmailSearchResult[]> {
  const keys = requiredGmailKeys();
  if (!keys) {
    console.error("[SWEETBABY] gmail search skipped — missing LOVABLE_API_KEY/GOOGLE_MAIL_API_KEY");
    return [];
  }
  const headers = gmailAuthHeaders(keys);

  const q = `(from:${email} OR to:${email})`;
  const listRes = await fetch(
    `${GATEWAY_URL}/users/me/messages?q=${encodeURIComponent(q)}&maxResults=${maxResults}`,
    { headers },
  );
  if (!listRes.ok) {
    console.error("[SWEETBABY] gmail search list error", listRes.status, await listRes.text().catch(() => ""));
    return [];
  }
  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = (listData.messages ?? []).map((m) => m.id);

  const results: GmailSearchResult[] = [];
  for (const id of ids) {
    const msgRes = await fetch(
      `${GATEWAY_URL}/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
      { headers },
    );
    if (!msgRes.ok) continue;
    const msg = (await msgRes.json()) as {
      snippet?: string;
      payload?: { headers?: Array<{ name: string; value: string }> };
    };
    const header = (name: string) => msg.payload?.headers?.find((h) => h.name === name)?.value ?? "";
    results.push({
      from: header("From"),
      subject: header("Subject"),
      date: header("Date"),
      snippet: msg.snippet ?? "",
    });
  }
  return results;
}

/**
 * Searches the studio's connected Gmail inbox through the same connector
 * gateway sendGmail already uses (Gmail's real REST API, proxied — search
 * syntax is Gmail's own: "from:x", "is:unread", "subject:...", free text,
 * etc). Returns short summaries only (no full body — call
 * getGmailMessageBody for one message's full text once you know its id).
 * Never throws: logs and returns [] on any failure, same as sendGmail's
 * best-effort contract, since this always runs inside an AI tool call or
 * an admin-only page that already has its own error handling. Free-text
 * query — only for trusted (admin) callers, unlike searchGmailByEmail.
 */
export async function searchGmail(query: string, maxResults = 10, connKey?: string): Promise<GmailSummary[]> {
  const keys = requiredGmailKeys(connKey);
  if (!keys) {
    console.error("[SWEETBABY] gmail search skipped — missing LOVABLE_API_KEY/GOOGLE_MAIL_API_KEY");
    return [];
  }
  try {
    const listUrl = new URL(`${GATEWAY_URL}/users/me/messages`);
    listUrl.searchParams.set("q", query);
    listUrl.searchParams.set("maxResults", String(Math.min(Math.max(maxResults, 1), 25)));
    const listRes = await fetch(listUrl.toString(), { headers: gmailAuthHeaders(keys) });
    if (!listRes.ok) {
      console.error("[SWEETBABY] gmail search list error", listRes.status, await listRes.text());
      return [];
    }
    const listJson = (await listRes.json()) as { messages?: Array<{ id: string }> };
    const ids = (listJson.messages ?? []).map((m) => m.id);
    if (ids.length === 0) return [];

    const summaries = await Promise.all(
      ids.map(async (id) => {
        const mUrl = `${GATEWAY_URL}/users/me/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`;
        const mRes = await fetch(mUrl, { headers: gmailAuthHeaders(keys) });
        if (!mRes.ok) return null;
        const m = await mRes.json();
        return {
          id: m.id,
          threadId: m.threadId,
          subject: gmailHeaderValue(m.payload?.headers, "Subject") || "(ללא נושא)",
          from: gmailHeaderValue(m.payload?.headers, "From"),
          date: gmailHeaderValue(m.payload?.headers, "Date"),
          snippet: m.snippet ?? "",
        } as GmailSummary;
      }),
    );
    return summaries.filter((s): s is GmailSummary => s !== null);
  } catch (e) {
    console.error("[SWEETBABY] gmail search failed", query, e);
    return [];
  }
}

/** Full plain-text body of one email, by id (from searchGmail's results). Returns null on failure or a not-found id. */
export async function getGmailMessageBody(id: string, connKey?: string): Promise<string | null> {
  const keys = requiredGmailKeys(connKey);
  if (!keys) {
    console.error("[SWEETBABY] gmail read skipped — missing LOVABLE_API_KEY/GOOGLE_MAIL_API_KEY");
    return null;
  }
  try {
    const res = await fetch(`${GATEWAY_URL}/users/me/messages/${id}?format=full`, { headers: gmailAuthHeaders(keys) });
    if (!res.ok) {
      console.error("[SWEETBABY] gmail read error", id, res.status, await res.text());
      return null;
    }
    const m = await res.json();
    const text = extractGmailPlainText(m.payload);
    return text || m.snippet || null;
  } catch (e) {
    console.error("[SWEETBABY] gmail read failed", id, e);
    return null;
  }
}

/** Sends the same message (optionally with attachments) to the studio inbox plus (optionally) the customer — deduped case-insensitively so a test order using the studio's own address (in any casing) never sends the same email twice to one inbox. */
export async function sendStudioAndCustomer(opts: {
  /** One address, or several (e.g. the account's and the one typed into the order) — duplicates are sent once. */
  customerEmail?: string | null | Array<string | null | undefined>;
  subject: string;
  html: string;
  attachments?: GmailAttachment[];
}): Promise<void> {
  const seen = new Set<string>();
  const recipients: string[] = [];
  const customers = Array.isArray(opts.customerEmail) ? opts.customerEmail : [opts.customerEmail];
  for (const raw of ["m0548529277@gmail.com", ...customers]) {
    if (!raw) continue;
    const normalized = raw.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    recipients.push(raw.trim());
  }
  for (const to of recipients) {
    await sendGmail({ to, subject: opts.subject, html: opts.html, attachments: opts.attachments });
  }
}

/**
 * Every Gmail account linked to this project through the Lovable connector.
 * The studio account is GOOGLE_MAIL_API_KEY; a second linked Gmail (e.g. the
 * owner's personal m0548529277) gets its own GOOGLE_MAIL_API_KEY_* secret —
 * we don't hard-code that name, we scan for any env var starting with
 * GOOGLE_MAIL_API_KEY and ask Gmail which address each one belongs to.
 * Cached per server instance. Added 2026-10-27 for the admin site bot.
 */
let gmailAccountsCache: { at: number; list: Array<{ email: string; connKey: string }> } | null = null;

export async function listGmailAccounts(): Promise<Array<{ email: string; connKey: string }>> {
  if (gmailAccountsCache && Date.now() - gmailAccountsCache.at < 10 * 60_000) return gmailAccountsCache.list;
  const lovableKey = process.env.LOVABLE_API_KEY;
  if (!lovableKey) return [];
  const keys = Object.entries(process.env)
    .filter(([k, v]) => k.startsWith("GOOGLE_MAIL_API_KEY") && !!v)
    .map(([, v]) => v as string);
  const list: Array<{ email: string; connKey: string }> = [];
  const uniqueKeys = [...new Set(keys)];
  for (const connKey of uniqueKeys) {
    // A busy gateway (429 / 5xx) must not make a linked mailbox look "not connected": retry, then fall back to the
    // address we already knew for this key.
    let found = "";
    for (let attempt = 0; attempt < 3 && !found; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 600 * attempt));
      try {
        const res = await fetch(`${GATEWAY_URL}/users/me/profile`, {
          headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": connKey },
        });
        if (res.ok) {
          const p = (await res.json()) as { emailAddress?: string };
          found = (p.emailAddress ?? "").toLowerCase();
          break;
        }
        if (res.status !== 429 && res.status < 500) break; // a real "not linked" answer
      } catch (e) {
        console.error("[SWEETBABY] gmail profile lookup failed", e);
      }
    }
    if (!found) found = gmailAccountsCache?.list.find((a) => a.connKey === connKey)?.email ?? "";
    if (found) list.push({ email: found, connKey });
  }
  // Only a complete answer is kept for 10 minutes; a partial one is retried on the next call.
  if (list.length === uniqueKeys.length) gmailAccountsCache = { at: Date.now(), list };
  else if (list.length) gmailAccountsCache = { at: Date.now() - 9.5 * 60_000, list };
  return list;
}

/** Picks a linked account by (partial) address; defaults to the studio account. */
export async function resolveGmailAccount(account?: string): Promise<{ email: string; connKey: string } | null> {
  const list = await listGmailAccounts();
  if (!list.length) return null;
  const want = (account ?? "").trim().toLowerCase();
  if (want) {
    const hit = list.find((a) => a.email === want || a.email.startsWith(want.split("@")[0]));
    if (hit) return hit;
    return null;
  }
  return list.find((a) => a.email === "m0548529277@gmail.com") ?? list[0];
}

/**
 * Creates a Gmail DRAFT (never sends). Plain-text body. When threadId is
 * given the draft is attached to that conversation as a reply.
 */
export async function createGmailDraft(opts: {
  connKey: string;
  fromEmail: string;
  to: string;
  subject: string;
  text: string;
  threadId?: string;
}): Promise<{ ok: true; draftId: string } | { ok: false; error: string }> {
  const keys = requiredGmailKeys(opts.connKey);
  if (!keys) return { ok: false, error: "חיבור הג׳ימייל לא מוגדר" };
  const html = `<div dir="rtl" style="font-family:sans-serif;white-space:pre-wrap">${opts.text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")}</div>`;
  const bodyB64 = chunk76(Buffer.from(html, "utf-8").toString("base64"));
  const mime = [
    `From: ${opts.fromEmail}`,
    `To: ${encodeAddressList(opts.to)}`,
    `Subject: ${encodeHeader(stripPinkHearts(opts.subject))}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    bodyB64,
  ].join("\r\n");
  const raw = toBase64Url(new TextEncoder().encode(mime));
  try {
    const res = await fetch(`${GATEWAY_URL}/users/me/drafts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...gmailAuthHeaders(keys) },
      body: JSON.stringify({ message: opts.threadId ? { raw, threadId: opts.threadId } : { raw } }),
    });
    if (!res.ok) {
      const t = await res.text();
      console.error("[SWEETBABY] gmail draft error", res.status, t);
      return { ok: false, error: `Gmail ${res.status}` };
    }
    const j = (await res.json()) as { id?: string };
    return { ok: true, draftId: j.id ?? "" };
  } catch (e) {
    console.error("[SWEETBABY] gmail draft failed", e);
    return { ok: false, error: "שגיאת רשת" };
  }
}

/** Low-level Gmail REST call through the connector gateway for a specific linked account. Returns parsed JSON or null (logged) on failure. */
export async function gmailApi<T = any>(connKey: string, path: string, init?: { method?: string; body?: unknown }): Promise<T | null> {
  const keys = requiredGmailKeys(connKey);
  if (!keys) return null;
  try {
    const doFetch = () =>
      fetch(`${GATEWAY_URL}${path}`, {
        method: init?.method ?? "GET",
        headers: { ...gmailAuthHeaders(keys), ...(init?.body ? { "Content-Type": "application/json" } : {}) },
        body: init?.body ? JSON.stringify(init.body) : undefined,
      });
    let res = await doFetch();
    // Gmail / the gateway says "too many requests" or is busy: wait a little and try again (reads only, max 2 more).
    const method = (init?.method ?? "GET").toUpperCase();
    for (let attempt = 1; attempt <= 2 && (res.status === 429 || res.status >= 500) && method === "GET"; attempt++) {
      await new Promise((r) => setTimeout(r, 700 * attempt + Math.floor(Math.random() * 300)));
      res = await doFetch();
    }
    if (!res.ok) {
      console.error("[SWEETBABY] gmailApi error", path.split("?")[0], res.status, (await res.text()).slice(0, 300));
      return null;
    }
    const text = await res.text();
    return (text ? JSON.parse(text) : {}) as T;
  } catch (e) {
    console.error("[SWEETBABY] gmailApi failed", path.split("?")[0], e);
    return null;
  }
}

export { decodeGmailBase64Url, extractGmailPlainText, gmailHeaderValue, encodeHeader as encodeGmailHeader, toBase64Url as gmailToBase64Url };

/**
 * Creates a designed (HTML + plain-text) draft, threaded as a reply when
 * threadId + inReplyTo are given. Never sends.
 */
export async function createGmailHtmlDraft(opts: {
  connKey: string;
  fromEmail: string;
  fromName?: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
}): Promise<string | null> {
  opts = { ...opts, html: await applyStoredEmailDesign(opts.html, opts.subject) };
  const b64 = (s: string) => chunk76(Buffer.from(s, "utf-8").toString("base64"));
  const boundary = `sb_alt_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const headers = [
    `From: ${opts.fromName ? `${encodeHeader(opts.fromName)} ` : ""}<${opts.fromEmail}>`,
    `To: ${encodeAddressList(opts.to)}`,
    `Subject: ${encodeHeader(stripPinkHearts(opts.subject))}`,
    ...(opts.inReplyTo ? [`In-Reply-To: ${opts.inReplyTo}`, `References: ${opts.references || opts.inReplyTo}`] : []),
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const mime = [
    ...headers,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(opts.text),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(opts.html),
    `--${boundary}--`,
  ].join("\r\n");
  const raw = toBase64Url(new TextEncoder().encode(mime));
  const res = await gmailApi<{ id?: string }>(opts.connKey, "/users/me/drafts", {
    method: "POST",
    body: { message: opts.threadId ? { raw, threadId: opts.threadId } : { raw } },
  });
  return res?.id ?? null;
}
