// Server-only: the two Gmail mailboxes of the owner as the phone line (extension 9 admin tools) talks about them.
//   "מייל אס" = s0548529277@gmail.com (the old studio mailbox)   "מייל אם" = m0548529277@gmail.com (the main one)
// Search can look in both, reading a mail needs the mailbox its id belongs to, and sending can go out from either one.
// The PIN checks stay in voice-chat.server.ts, in front of every tool — nothing here is reachable without them.

export type Mailbox = "s" | "m";
export type MailboxChoice = Mailbox | "both";

export const MAILBOX_EMAIL: Record<Mailbox, string> = {
  s: "s0548529277@gmail.com",
  m: "m0548529277@gmail.com",
};
export const MAILBOX_NAME: Record<Mailbox, string> = { s: "מייל אס", m: "מייל אם" };

/** Spoken name of a mailbox ("מייל אס" / "מייל אם"). */
export function mailboxName(mailbox: Mailbox): string {
  return MAILBOX_NAME[mailbox];
}

/**
 * Whatever the model (or the caller) called the mailbox -> a choice. Accepts "s" / "m" / "both", the spoken names
 * ("מייל אס", "אס", "אם"), a full address, or "שניהם" / "כולם". Anything unknown (or missing) gives `fallback`.
 */
export function normalizeMailbox(value: string | null | undefined, fallback: MailboxChoice): MailboxChoice {
  const v = (value ?? "").trim().toLowerCase().replace(/["'׳״]/g, "");
  if (!v) return fallback;
  if (v === "both" || /שניהם|שתיהן|כולם|כל התיבות|שתי התיבות/.test(v)) return "both";
  if (v === "s" || v.startsWith("s0548529277") || /(^|\s)אס($|\s)/.test(v)) return "s";
  if (v === "m" || v.startsWith("m0548529277") || /(^|\s)אם($|\s)/.test(v)) return "m";
  return fallback;
}

/** Which mailbox an address is (null for anything else). */
export function mailboxOfEmail(email: string | null | undefined): Mailbox | null {
  const e = (email ?? "").trim().toLowerCase();
  if (e === MAILBOX_EMAIL.s) return "s";
  if (e === MAILBOX_EMAIL.m) return "m";
  return null;
}

/** The mailboxes a search should cover. */
export function mailboxesOf(choice: MailboxChoice): Mailbox[] {
  return choice === "both" ? ["m", "s"] : [choice];
}

/** Gmail's Date header -> epoch ms (0 when it cannot be read, so such a mail sorts last). */
export function parseMailDate(value: string | null | undefined): number {
  const t = Date.parse(value ?? "");
  return Number.isNaN(t) ? 0 : t;
}

export type OwnerMailSummary = {
  mailbox: Mailbox;
  /** What to say aloud: "מייל אס" / "מייל אם". */
  mailboxName: string;
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
};

/** Merges the results of several mailboxes, newest first, at most `limit`. */
export function mergeMailResults<T extends { date: string }>(lists: T[][], limit: number): T[] {
  return lists
    .flat()
    .sort((a, b) => parseMailDate(b.date) - parseMailDate(a.date))
    .slice(0, Math.max(1, limit));
}

type Account = { email: string; connKey: string };

async function accountOf(mailbox: Mailbox): Promise<Account | null> {
  const { resolveGmailAccount } = await import("@/integrations/google/gmail.server");
  const acc = await resolveGmailAccount(MAILBOX_EMAIL[mailbox]);
  // resolveGmailAccount matches by the part before the @, so make sure it really is this mailbox.
  return acc && mailboxOfEmail(acc.email) === mailbox ? acc : null;
}

export type OwnerSearchResult = {
  results: OwnerMailSummary[];
  /** Mailboxes that were asked for but are not linked to the site right now. */
  notConnected: Mailbox[];
};

/** Search one mailbox or both, newest first (max 8). */
export async function searchOwnerMail(query: string, choice: MailboxChoice, limit = 8): Promise<OwnerSearchResult> {
  const { searchGmail } = await import("@/integrations/google/gmail.server");
  const notConnected: Mailbox[] = [];
  const lists = await Promise.all(
    mailboxesOf(choice).map(async (mailbox): Promise<OwnerMailSummary[]> => {
      const acc = await accountOf(mailbox);
      if (!acc) {
        notConnected.push(mailbox);
        return [];
      }
      const rows = await searchGmail(query, limit, acc.connKey);
      return rows.map((r) => ({
        mailbox,
        mailboxName: mailboxName(mailbox),
        id: r.id,
        subject: r.subject,
        from: r.from,
        date: r.date,
        snippet: r.snippet,
      }));
    }),
  );
  return { results: mergeMailResults(lists, limit), notConnected };
}

/** Full text of one mail. Without a mailbox both are tried (m first, then s) — an id only exists in one of them. */
export async function readOwnerMail(id: string, choice: MailboxChoice): Promise<{ mailbox: Mailbox; body: string } | null> {
  const { getGmailMessageBody } = await import("@/integrations/google/gmail.server");
  for (const mailbox of mailboxesOf(choice)) {
    const acc = await accountOf(mailbox);
    if (!acc) continue;
    const body = await getGmailMessageBody(id, acc.connKey);
    if (body) return { mailbox, body };
  }
  return null;
}

export type OwnerSendResult = { ok: boolean; mailbox: Mailbox; message: string };

/**
 * Sends a new mail from the chosen mailbox ("both" is not a sending choice and counts as m).
 * m goes through the site's normal sender (brand design wrapped around the text, as before);
 * s goes out as a plain-text mail through the s connection ("Sweetbaby <s0548529277@gmail.com>").
 */
export async function sendOwnerMail(opts: { mailbox: MailboxChoice; to: string; subject: string; body: string }): Promise<OwnerSendResult> {
  const mailbox: Mailbox = opts.mailbox === "s" ? "s" : "m";
  const name = mailboxName(mailbox);
  try {
    if (mailbox === "m") {
      const { sendGmail } = await import("@/integrations/google/gmail.server");
      const sent = await sendGmail({ to: opts.to, subject: opts.subject, html: opts.body.replace(/\n/g, "<br>") });
      return sent ? { ok: true, mailbox, message: `המייל נשלח מ${name}.` } : { ok: false, mailbox, message: `השליחה מ${name} נכשלה מסיבה טכנית.` };
    }
    const acc = await accountOf("s");
    if (!acc) return { ok: false, mailbox, message: `${name} לא מחובר כרגע לאתר, לא שלחתי כלום. אפשר לשלוח מ${mailboxName("m")} במקום.` };
    const { gmailApi } = await import("@/integrations/google/gmail.server");
    const { buildRaw } = await import("./mailchat-core.server");
    const raw = buildRaw({ fromName: "Sweetbaby", fromEmail: acc.email, to: [opts.to], subject: opts.subject, text: opts.body });
    const sent = await gmailApi<{ id?: string }>(acc.connKey, "/users/me/messages/send", { method: "POST", body: { raw } });
    return sent?.id ? { ok: true, mailbox, message: `המייל נשלח מ${name}.` } : { ok: false, mailbox, message: `השליחה מ${name} נכשלה מסיבה טכנית.` };
  } catch (e: any) {
    return { ok: false, mailbox, message: `השליחה מ${name} נכשלה: ${e?.message ?? "שגיאה לא צפויה"}` };
  }
}
