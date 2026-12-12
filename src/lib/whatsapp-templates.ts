// Plain constants (no `.server` suffix): the WhatsApp message templates of this site's WhatsApp Business
// account, shared by the admin screen (client) and the admin server functions.
//
// 2026-12-07: the studio moved to the 053-418-1051 connection (account "Lovable Labs"). The old template
// `ssweetbabyphotoshop` exists ONLY in the old account of the 058 line, so sending it through 053 would fail with
// Meta error 132001 — it is no longer listed. These three are the templates of the new account (same names as the
// photographer site uses; the account is shared).
//
// `name` is sent VERBATIM as the Meta template name — it must match the real name in WhatsApp Manager
// character for character (a wrong name fails live with Meta error 132001). Only confirmed names belong here.
//
// Confirmed 2026-12-07 (WhatsApp Manager -> Message templates, account "Lovable Labs", all Hebrew "he", category Utility,
// created from Meta's template library, status "under review" at creation but usable right away):
//   session_reminder  — "שלום {{1}}, זוהי תזכורת לגבי הפגישה הקרובה שלך עם {{2}} ב-{{3}} בשעה {{4}}. מצפים לראותכם!" (+ a static url button)
//   session_confirmed — "היי {{1}}, הפגישה שלך נקבעה ל{{2}}. שירות: {{3}} מספר אישור: {{4}} אנחנו מצפים לביקורך."
//   session_feedback  — "היי {{1}}, בקשת השירות שסיימנו בתאריך {{2}} סגורה כעת. דרג את החוויה שלך מ-1 עד 5 ושתף כל משוב כדי לעזור לנו להשתפר."
// `body` below is that text, used to show the real message in the conversation view (the site cannot read it back from Meta).

import { cleanName } from "./whatsapp-names";

/** `defaultValue` pre-fills the field on /admin/whatsapp (still editable). Markers inside the text: "@today" = Israel date dd/mm/yyyy, "@now" = Israel time HH:MM, "@code" = a short reference like 1812-2215 (day+month-hour+minute). `firstNameOnly` (only on the `name` param) = the template wants a first name, so only the first word of a known name is filled in. */
export type WhatsAppTemplateParam = { key: string; label: string; defaultValue?: string; firstNameOnly?: boolean };

export type WhatsAppTemplateDef = {
  /** Meta template name, sent verbatim. */
  name: string;
  /** Alias of `name` (same value) so screens ported from the studio site, which reads `id`, keep working. */
  id: string;
  label: string;
  language: string;
  /** The template text with {{1}}.. markers, for the conversation view. */
  body?: string;
  params: WhatsAppTemplateParam[];
  /** Only for a template whose button url ends in a variable ({{1}}): the label of the one value the admin types. A static url button leaves this unset. */
  buttonUrl?: { label: string };
};

export const WHATSAPP_TEMPLATES: WhatsAppTemplateDef[] = [
  {
    name: "session_reminder",
    id: "session_reminder",
    label: "תזכורת לפגישה",
    language: "he",
    body: "שלום {{1}}, זוהי תזכורת לגבי הפגישה הקרובה שלך עם {{2}} ב-{{3}} בשעה {{4}}. מצפים לראותכם!",
    params: [
      { key: "name", label: "שם הלקוחה", defaultValue: "לקוחה" },
      { key: "business", label: "שם העסק", defaultValue: "סוויט בייבי" },
      { key: "date", label: "תאריך", defaultValue: "@today" },
      { key: "time", label: "שעה", defaultValue: "@now" },
    ],
  },
  {
    name: "session_confirmed",
    id: "session_confirmed",
    label: "אישור פגישה",
    language: "he",
    body: "היי {{1}}, הפגישה שלך נקבעה ל{{2}}. שירות: {{3}} מספר אישור: {{4}} אנחנו מצפים לביקורך.",
    params: [
      { key: "name", label: "שם הלקוחה", defaultValue: "לקוחה" },
      { key: "when", label: "מועד הפגישה", defaultValue: "@today בשעה @now" },
      { key: "service", label: "שירות", defaultValue: "צילום" },
      { key: "code", label: "מספר אישור", defaultValue: "@code" },
    ],
  },
  {
    name: "session_feedback",
    id: "session_feedback",
    label: "משוב אחרי הפגישה",
    language: "he",
    body: "היי {{1}}, בקשת השירות שסיימנו בתאריך {{2}} סגורה כעת. דרג את החוויה שלך מ-1 עד 5 ושתף כל משוב כדי לעזור לנו להשתפר.",
    params: [
      { key: "name", label: "שם הלקוחה", defaultValue: "לקוחה" },
      { key: "date", label: "תאריך הפגישה", defaultValue: "@today" },
    ],
  },
];

/**
 * The value for a template's `name` param when the customer's name is known (the full name, or only the first word when the
 * param says `firstNameOnly`); null when the name is unknown / a placeholder or the template has no `name` param — the caller then
 * keeps the default ("לקוחה").
 */
export function templateNameParam(templateName: string, contactName: string | null | undefined): string | null {
  const p = findWhatsAppTemplate(templateName)?.params.find((x) => x.key === "name");
  const n = cleanName(contactName);
  if (!p || !n) return null;
  return p.firstNameOnly ? n.split(" ")[0] : n;
}

/** Initial field values for a template, by param key (only params that have a default). `contactName` = the known name of the customer: it replaces the default in the `name` param. */
export function templateDefaultParams(name: string, contactName?: string | null): Record<string, string> {
  const t = findWhatsAppTemplate(name);
  const out: Record<string, string> = {};
  const now = new Date();
  const fmt = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", ...o }).format(now);
  const today = fmt({ day: "2-digit", month: "2-digit", year: "numeric" });
  const time = fmt({ hour: "2-digit", minute: "2-digit", hour12: false });
  const code = `${fmt({ day: "2-digit", month: "2-digit" }).replace("/", "")}-${time.replace(":", "")}`;
  for (const p of t?.params ?? []) {
    if (!p.defaultValue) continue;
    out[p.key] = p.defaultValue.replaceAll("@today", today).replaceAll("@now", time).replaceAll("@code", code);
  }
  const known = templateNameParam(name, contactName);
  if (known) out.name = known;
  return out;
}

export function findWhatsAppTemplate(name: string): WhatsAppTemplateDef | undefined {
  return WHATSAPP_TEMPLATES.find((t) => t.name === name);
}

/** The message as the customer sees it (template body with the values filled in); falls back to "[label] label: value · ..." when the body is not known. */
export function templateSummary(def: WhatsAppTemplateDef, params: string[]): string {
  if (def.body) {
    return def.body.replace(/\{\{(\d+)\}\}/g, (_m, n) => params[Number(n) - 1] ?? "");
  }
  const parts = def.params.map((p, i) => `${p.label.replace(/\s*\(.*\)\s*$/, "")}: ${params[i] ?? ""}`);
  return `[${def.label}] ${parts.join(" · ")}`;
}
