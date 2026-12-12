// Sends the "new lead" e-mail to the owner for the sources that had no alert (see lead-alert.ts).
// Opt-in: option `lead_alert_all_sources` (OFF by default). NEVER throws, so a mail problem can never lose or delay a lead.
// The score and rating in the subject appear only while `admin_lead_scoring` is on. The owner's and her husband's own test
// contacts get no mail (same rule as the quiz mail). One automatic mail per person: a person already mailed in the last 72h by any
// lead mail (funnel / visitor alert / this one) gets "duplicate" and no second mail, except a new HOT one (lead-hygiene.ts).
// The dependencies are injectable so the logic is covered by tests.
import { isOptionOn, type OptionsMap } from "./site-options";
import { DEFAULT_WEIGHTS, scoreLead, type ScoreWeights } from "./lead-score";
import { isOwnerTestContact } from "./lead-exclusions";
import { LEAD_ALERT_ROW_SOURCE, leadAlertHtml, leadAlertSubject, toScorable, type LeadAlertInput, type LeadAlertScore } from "./lead-alert";

const OWNER_EMAIL = "m0548529277@gmail.com";

export type AlertResult = "sent" | "off" | "owner_test" | "no_contact" | "not_first" | "duplicate" | "failed";

export type AlertDeps = {
  loadOptions: () => Promise<OptionsMap>;
  loadWeights: () => Promise<ScoreWeights>;
  /** the signed "לא רלוונטי / שנה סטטוס" block (opens a row in the leads board); "" when it cannot be made */
  statusButtons: (lead: LeadAlertInput) => Promise<string>;
  send: (mail: { to: string; subject: string; html: string; fromName: string }) => Promise<boolean>;
  /** WhatsApp only: true when this message is the first ever from the number */
  isFirstWhatsAppMessage: (phone: string) => Promise<boolean>;
  /** false = the same person already got a lead mail in the last 72h (a new hot lead is still allowed); must fail open (true) */
  noticeAllowed: (lead: LeadAlertInput, hot: boolean) => Promise<boolean>;
  /** writes the sent mail into the lead-notice log; never throws */
  recordNotice: (lead: LeadAlertInput, hot: boolean) => Promise<void>;
};

function defaultDeps(): AlertDeps {
  return {
    loadOptions: async () => (await import("./site-options.server")).loadSiteOptions(),
    loadWeights: async () => (await import("./lead-score.server")).loadLeadScoreWeights(),
    statusButtons: async (lead) => {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { findOrCreateLeadId, leadStatusButtonsHtml } = await import("./lead-status.server");
        const id = await findOrCreateLeadId(supabaseAdmin as any, {
          name: lead.name,
          phone: lead.phone,
          email: lead.email,
          source: LEAD_ALERT_ROW_SOURCE[lead.source],
          message: lead.message,
        });
        return id ? await leadStatusButtonsHtml(id) : "";
      } catch {
        return "";
      }
    },
    send: async (mail) => {
      const { sendGmail } = await import("@/integrations/google/gmail.server");
      return !!(await sendGmail({ to: mail.to, subject: mail.subject, html: mail.html, fromName: mail.fromName }));
    },
    isFirstWhatsAppMessage: async (phone) => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { count, error } = await (supabaseAdmin as any).from("whatsapp_messages").select("id", { count: "exact", head: true }).eq("phone", phone);
      if (error || count == null) return false; // unsure = no mail (a read problem must never turn into a mail per message)
      return count <= 1;
    },
    noticeAllowed: async (lead, hot) => {
      try {
        const { leadNoticeAllowed } = await import("./lead-hygiene.server");
        return await leadNoticeAllowed({ phone: lead.phone, email: lead.email, hot });
      } catch {
        return true; // a hygiene problem never swallows a lead mail
      }
    },
    recordNotice: async (lead, hot) => {
      try {
        const { recordLeadNotice } = await import("./lead-hygiene.server");
        await recordLeadNotice({ phone: lead.phone, email: lead.email, hot });
      } catch {
        /* best effort */
      }
    },
  };
}

/** Mails the owner about one new lead. Returns what happened; never throws. */
export async function notifyNewLead(lead: LeadAlertInput, overrides: Partial<AlertDeps> = {}): Promise<AlertResult> {
  const deps = { ...defaultDeps(), ...overrides };
  try {
    const options = await deps.loadOptions();
    if (!isOptionOn(options, "lead_alert_all_sources")) return "off";
    if (!String(lead.phone ?? "").trim() && !String(lead.email ?? "").trim()) return "no_contact";
    if (isOwnerTestContact({ name: lead.name, phone: lead.phone, email: lead.email })) return "owner_test";

    let score: LeadAlertScore | null = null;
    if (isOptionOn(options, "admin_lead_scoring")) {
      try {
        const weights = await deps.loadWeights();
        score = scoreLead(toScorable(lead), weights ?? DEFAULT_WEIGHTS);
      } catch {
        score = null; // no rating is better than no mail
      }
    }
    // Same person already mailed in the last 72h = no second mail. Checked BEFORE the status buttons are built, because building them
    // opens a row in the leads board: a suppressed mail must not leave a new row behind. A failing check lets the mail through.
    const hot = score?.tier === "hot";
    let allowed = true;
    try {
      allowed = await deps.noticeAllowed(lead, hot);
    } catch {
      allowed = true;
    }
    if (!allowed) return "duplicate";
    const statusButtonsHtml = await deps.statusButtons(lead);
    const ok = await deps.send({
      to: OWNER_EMAIL,
      subject: leadAlertSubject(lead, score),
      html: leadAlertHtml(lead, { score, statusButtonsHtml }),
      fromName: "Sweetbaby · לידים",
    });
    if (ok) {
      try {
        await deps.recordNotice(lead, hot);
      } catch {
        /* best effort */
      }
    }
    return ok ? "sent" : "failed";
  } catch (e) {
    console.error("[SWEETBABY] new-lead alert failed", e instanceof Error ? e.message : "unknown");
    return "failed";
  }
}

/**
 * Called by the WhatsApp webhook for each new plain-text message: mails the owner only for the FIRST message ever from a number
 * (a duplicate delivery never gets here, the webhook skips it). Never throws.
 */
export async function notifyNewWhatsAppContact(
  msg: { phone: string; contactName: string | null; body: string | null },
  overrides: Partial<AlertDeps> = {},
): Promise<AlertResult> {
  const deps = { ...defaultDeps(), ...overrides };
  try {
    // The option is checked first so that nothing is read from the messages table while the feature is off.
    if (!isOptionOn(await deps.loadOptions(), "lead_alert_all_sources")) return "off";
    if (!(await deps.isFirstWhatsAppMessage(msg.phone))) return "not_first";
    return await notifyNewLead({ source: "whatsapp", name: msg.contactName, phone: msg.phone, message: msg.body }, overrides);
  } catch (e) {
    console.error("[SWEETBABY] whatsapp new-lead alert failed", e instanceof Error ? e.message : "unknown");
    return "failed";
  }
}
