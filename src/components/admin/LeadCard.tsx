import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, Circle, Clock, Flame, Loader2, Mail, MessageCircle, Phone, RotateCcw, StickyNote, UserCheck, X } from "lucide-react";
import { LEAD_STAGES, tomorrowMorningIso } from "@/lib/lead-status";
import { hebrewDate } from "@/lib/hebrew-date";
import {
  SOURCE_LABEL,
  STAGE_STRIPE,
  STEPS,
  TOPIC_LABEL,
  isOverdueNew,
  isQuiet,
  leadDisplayName,
  shorten,
  stepIndex,
  telHref,
  waLink,
  waitingLabel,
  type LeadRow,
} from "@/lib/leads-view";

// One lead as a client-style card (same look as the cards of /admin/newborn-packages): a side stripe in the colour of
// the stage, the name, tags, contact line, what she asked, how long she has been waiting, the five-step stepper and the
// simple action buttons. All the saving is done by the page through `onUpdate`.

// Written into notes by email-drafts.server.ts (DRAFT_READY_NOTE) when the assistant prepared a Gmail draft that she has not sent yet.
const DRAFT_READY_NOTE = "✍️ הוכנה טיוטה (לא נשלחה)";

const STAGE_TAG: Record<string, string> = Object.fromEntries(LEAD_STAGES.map((s) => [s.key, s.cls]));
const STAGE_LABEL: Record<string, string> = Object.fromEntries(LEAD_STAGES.map((s) => [s.key, s.label]));

const ACTION_BTN =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-primary/15 px-3 text-sm text-primary transition-colors hover:bg-primary/5 disabled:cursor-default disabled:opacity-50";

function Tag({ className, children, title }: { className: string; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${className}`}>
      {children}
    </span>
  );
}

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" }) : "—");

export type LeadUpdate = (patch: Partial<LeadRow>, okMessage?: string) => Promise<void>;

export function LeadCard({
  lead: l,
  now,
  hot,
  scoreBadge,
  journey,
  onUpdate,
}: {
  lead: LeadRow;
  now: number;
  hot: boolean;
  scoreBadge?: ReactNode;
  journey?: ReactNode;
  onUpdate: LeadUpdate;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [fullText, setFullText] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);

  const run = async (key: string, patch: Partial<LeadRow>, ok?: string) => {
    setBusy(key);
    try {
      await onUpdate(patch, ok);
    } finally {
      setBusy(null);
    }
  };

  const idx = stepIndex(l.status);
  const closed = l.status === "booked" || l.status === "not_relevant";
  const msg = shorten(l.message, 170);
  const draftReady = l.status === "new" && !!l.notes?.includes(DRAFT_READY_NOTE);
  const overdue = isOverdueNew(l, now);
  const quiet = isQuiet(l, now);
  const remindMs = l.remind_at ? Date.parse(l.remind_at) : NaN;
  const remindDue = l.status === "follow_up" && Number.isFinite(remindMs) && remindMs <= now;

  const waitTone = overdue
    ? "bg-rose-100 text-rose-800"
    : l.status === "new"
      ? "bg-amber-100 text-amber-900"
      : quiet
        ? "bg-amber-100 text-amber-900"
        : "bg-muted text-muted-foreground";

  return (
    <article
      className={`min-w-0 rounded-2xl border border-r-4 p-4 shadow-sm sm:p-5 ${STAGE_STRIPE[l.status] ?? "border-r-stone-300"} ${
        hot ? "border-orange-300 bg-orange-50/60" : "border-primary/15 bg-card"
      } ${l.status === "not_relevant" ? "opacity-80" : ""}`}
    >
      {/* name + tags + waiting */}
      <div className="mb-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <h4 className="break-words font-display text-lg leading-tight text-primary [overflow-wrap:anywhere]">{leadDisplayName(l)}</h4>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {hot && (
              <Tag className="border border-orange-300 bg-orange-100 text-orange-800" title="הפנייה סומנה כחמה">
                <Flame className="h-3 w-3" aria-hidden /> ליד חם
              </Tag>
            )}
            <Tag className={STAGE_TAG[l.status] ?? "bg-muted text-muted-foreground"}>{STAGE_LABEL[l.status] ?? l.status}</Tag>
            <Tag className="bg-muted text-muted-foreground">{SOURCE_LABEL[l.source] ?? l.source}</Tag>
            <Tag className="bg-blush/50 text-primary">{TOPIC_LABEL[l.topic] ?? l.topic}</Tag>
            {l.referred_to_shulamit && <Tag className="bg-forest/10 text-forest">הועברה לשולמית</Tag>}
            {draftReady && <Tag className="bg-amber-100 text-amber-900">טיוטה מחכה בג׳ימייל · עוד לא נשלחה</Tag>}
            {scoreBadge}
          </div>
        </div>
        {!closed && (
          <Tag className={waitTone} title={`פנתה ב-${fmtDate(l.first_contact_at)}`}>
            <Clock className="h-3 w-3" aria-hidden /> {waitingLabel(l, now)}
          </Tag>
        )}
      </div>

      {/* contact line */}
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-0 text-sm">
        {l.phone ? (
          <span className="inline-flex items-center">
            <a href={telHref(l.phone)} dir="ltr" className="inline-flex min-h-10 items-center gap-1.5 text-forest hover:text-primary">
              <Phone className="h-3.5 w-3.5" aria-hidden /> {l.phone}
            </a>
            <a
              href={waLink(l.phone)}
              target="_blank"
              rel="noreferrer"
              aria-label="פתיחה בוואטסאפ"
              title="פתיחה בוואטסאפ"
              className="grid h-10 w-10 place-items-center text-emerald-700 hover:text-emerald-900"
            >
              <MessageCircle className="h-4 w-4" />
            </a>
          </span>
        ) : (
          <span className="inline-flex min-h-10 items-center gap-1.5 text-xs text-muted-foreground">
            <Phone className="h-3.5 w-3.5 opacity-40" aria-hidden /> אין טלפון
          </span>
        )}
        {l.email ? (
          <a href={`mailto:${l.email}`} dir="ltr" className="inline-flex min-h-10 min-w-0 items-center gap-1.5 break-all text-forest hover:text-primary">
            <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden /> {l.email}
          </a>
        ) : (
          <span className="inline-flex min-h-10 items-center gap-1.5 text-xs text-muted-foreground">
            <Mail className="h-3.5 w-3.5 opacity-40" aria-hidden /> אין מייל
          </span>
        )}
      </div>

      {/* what she asked */}
      {l.message?.trim() && (
        <p className="mb-3 whitespace-pre-line break-words rounded-xl bg-blush/30 p-3 text-sm leading-relaxed text-foreground/85 [overflow-wrap:anywhere]">
          {fullText || !msg.truncated ? l.message.trim() : msg.text}
          {msg.truncated && (
            <button type="button" onClick={() => setFullText((v) => !v)} className="mr-1.5 inline-flex min-h-8 items-center text-xs font-medium text-primary underline">
              {fullText ? "פחות" : "עוד..."}
            </button>
          )}
        </p>
      )}

      {/* dates, reminder */}
      <div className="mb-3 space-y-0.5 text-xs text-muted-foreground">
        <div>
          פנתה: {fmtDate(l.first_contact_at)}
          {hebrewDate(l.first_contact_at) ? ` · ${hebrewDate(l.first_contact_at)}` : ""}
        </div>
        {l.last_contact_at && l.status !== "new" && <div>קשר אחרון: {fmtDate(l.last_contact_at)}</div>}
        {l.follow_up_sent_at && <div className="text-amber-700">מעקב נשלח: {fmtDate(l.follow_up_sent_at)}</div>}
        {quiet && <div className="font-medium text-amber-700">נענתה ושקטה כבר כמה ימים — כדאי מעקב</div>}
        {l.status === "follow_up" && l.remind_at && (
          <div className={`font-medium ${remindDue ? "text-rose-700" : "text-amber-700"}`}>
            ⏰ {remindDue ? "הגיע זמן התזכורת" : "תזכורת"}:{" "}
            {new Date(l.remind_at).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
            {hebrewDate(l.remind_at) ? ` · ${hebrewDate(l.remind_at)}` : ""}
          </div>
        )}
      </div>

      {/* stepper: חדש ← נענתה ← בשיחה ← מעקב ← סגרה (a click changes the stage) */}
      <div className="mb-2 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${idx < 0 ? 0 : ((idx + 1) / STEPS.length) * 100}%` }} />
        </div>
        <span className="whitespace-nowrap text-[11px] text-muted-foreground">
          {l.status === "not_relevant" ? "לא רלוונטית" : `${Math.max(idx + 1, 0)}/${STEPS.length}`}
        </span>
      </div>
      <div className="mb-3 grid grid-cols-5 gap-1.5" role="group" aria-label="שלב הליד">
        {STEPS.map((s, i) => {
          const current = s.key === l.status;
          const done = idx >= 0 && i < idx;
          const isBusy = busy === `step:${s.key}`;
          return (
            <button
              key={s.key}
              type="button"
              disabled={!!busy || current}
              aria-current={current ? "step" : undefined}
              onClick={() => run(`step:${s.key}`, { status: s.key }, `עודכן: ${STAGE_LABEL[s.key] ?? s.label}`)}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] transition-colors sm:text-xs ${
                current
                  ? "bg-primary text-primary-foreground"
                  : done
                    ? "bg-forest/10 text-forest hover:bg-forest/20"
                    : "bg-cream/60 text-muted-foreground hover:bg-cream"
              }`}
            >
              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : done || (current && s.key === "booked") ? <Check className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* simple actions */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {l.status === "booked" ? (
          <Link to="/admin/newborn-packages" search={{ fromLead: l.id } as never} className={`${ACTION_BTN} col-span-2 border-forest bg-forest text-white hover:bg-forest/90 hover:text-white`}>
            <UserCheck className="h-4 w-4" /> פתיחת כרטיס לקוח
          </Link>
        ) : l.status === "not_relevant" ? (
          <button type="button" disabled={!!busy} onClick={() => run("reopen", { status: "new" }, "הוחזרה לטיפול")} className={`${ACTION_BTN} col-span-2`}>
            {busy === "reopen" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} החזרה לטיפול
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={!!busy || l.status === "replied"}
              onClick={() => run("replied", { status: "replied" }, "סומנה כנענתה")}
              className={`${ACTION_BTN} ${l.status === "new" ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : ""}`}
            >
              {busy === "replied" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} נענתה
            </button>
            <button type="button" disabled={!!busy || l.status === "in_talk"} onClick={() => run("in_talk", { status: "in_talk" }, "סומנה כבשיחה")} className={ACTION_BTN}>
              {busy === "in_talk" ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />} בשיחה
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => run("remind", { status: "follow_up", remind_at: tomorrowMorningIso() }, "התזכורת נקבעה למחר ב-08:00")}
              className={ACTION_BTN}
            >
              {busy === "remind" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />} תזכירי לי מחר
            </button>
            <button type="button" disabled={!!busy} onClick={() => run("not_relevant", { status: "not_relevant" }, "סומנה כלא רלוונטית")} className={`${ACTION_BTN} text-muted-foreground`}>
              {busy === "not_relevant" ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} לא רלוונטי
            </button>
          </>
        )}
      </div>

      {/* details: topic + notes */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-primary/10 pt-3">
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          נושא
          <select
            className="h-10 rounded-xl border bg-background px-2 text-base text-foreground sm:text-sm"
            value={l.topic}
            onChange={(e) => onUpdate({ topic: e.target.value })}
          >
            {Object.entries(TOPIC_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setNotesOpen((v) => !v)} aria-expanded={notesOpen} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-xs text-primary hover:bg-primary/5">
          <StickyNote className="h-3.5 w-3.5" /> הערות
          {l.notes?.trim() && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-label="יש הערות" />}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${notesOpen ? "rotate-180" : ""}`} />
        </button>
      </div>
      {notesOpen && (
        <textarea
          defaultValue={l.notes ?? ""}
          rows={3}
          placeholder="הערות פנימיות על הליד"
          className="mt-2 w-full rounded-xl border bg-background p-2.5 text-base sm:text-sm"
          onBlur={(e) => {
            if ((e.target.value || null) !== (l.notes || null)) void onUpdate({ notes: e.target.value || null });
          }}
        />
      )}

      {journey}
    </article>
  );
}
