import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getBotVoiceGender,
  getNoAiBookingMode,
  getThinkingFillerEnabled,
  getThinkingFillerMusicId,
  getVoiceMenuMode,
  listNoAiBookingSessions,
  listVoiceBotPhrases,
  resetVoiceBotPhrase,
  setBotVoiceGender,
  setNoAiBookingMode,
  setThinkingFillerEnabled,
  setThinkingFillerMusicId,
  setVoiceMenuMode,
  updateVoiceBotPhrase,
  type NoAiBookingSessionRow,
  type VoiceBotPhraseRow,
} from "@/lib/admin-voice-phrases.functions";
import {
  getVoiceAudioSettings,
  setVoiceAudioSettings,
  uploadVoiceAudioToYemot,
  type VoiceAudioUploadResult,
} from "@/lib/admin-voice-audio.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Mic, RotateCcw, Save, Sparkles, ListChecks, PhoneCall, CalendarCheck2, Keyboard, MicOff, VenusAndMars, User, UserRound, Timer, TimerOff, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { VOICE_AUDIO_MAYA_ONLY_KEYS } from "@/lib/voice-audio";
import { AdminPageHeader, EmptyState } from "@/components/admin/AdminUI";

export const Route = createFileRoute("/_authenticated/admin/voice-bot-text")({
  component: VoiceBotTextAdmin,
});

// Which phrases each menu mode actually speaks — the rest render a "לא
// בשימוש כרגע" badge so it's clear at a glance why editing one might not
// change anything heard on a call right now. Every phrase not listed under
// a mode here (greeting, menu_prompt, leave_message_thanks, didnt_hear,
// no_human_transfer, temporary_error, final_error_hangup) is spoken
// regardless of mode, so those three sets don't need to repeat them.
const INACTIVE_IN_MODE: Record<"ai" | "fixed" | "dtmf", Set<string>> = {
  ai: new Set([
    "studio_blurb",
    "props_blurb",
    "arrival_spoken",
    "guide_choice_prompt",
    "full_guide_spoken",
    "menu_prompt_dtmf",
    "dtmf_leave_message_confirm",
    "dtmf_leave_message_redo",
    "personal_message_intro",
    "personal_messages_none",
    "transfer_to_ai_intro",
  ]),
  fixed: new Set([
    "menu_prompt_dtmf",
    "dtmf_leave_message_confirm",
    "dtmf_leave_message_redo",
    "personal_message_intro",
    "personal_messages_none",
    "transfer_to_ai_intro",
  ]),
  // "dtmf" mode skips studio_blurb (option 1 goes straight to booking) and
  // guide_choice_prompt (option 4 plays the full guide directly, no
  // sub-question) — see DTMF_MENU_STEPS above for the exact flow.
  dtmf: new Set(["studio_blurb", "guide_choice_prompt", "menu_prompt"]),
};

function PhraseCard({ row, menuMode }: { row: VoiceBotPhraseRow; menuMode: "ai" | "fixed" | "dtmf" }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState(row.value);
  const [saving, setSaving] = useState(false);
  const doUpdate = useServerFn(updateVoiceBotPhrase);
  const doReset = useServerFn(resetVoiceBotPhrase);
  const changed = draft !== row.value;
  const inactive = INACTIVE_IN_MODE[menuMode].has(row.key);

  const save = async () => {
    setSaving(true);
    try {
      await doUpdate({ data: { key: row.key, value: draft } });
      toast.success("נשמר — עכשיו יעבוד ישירות בשיחות הבאות");
      qc.invalidateQueries({ queryKey: ["admin-voice-bot-phrases"] });
    } catch (e: any) {
      toast.error(e?.message ?? "השמירה נכשלה");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!confirm("לאפס לניסוח המקורי?")) return;
    setSaving(true);
    try {
      await doReset({ data: { key: row.key } });
      toast.success("אופס לברירת המחדל");
      qc.invalidateQueries({ queryKey: ["admin-voice-bot-phrases"] });
    } catch (e: any) {
      toast.error(e?.message ?? "האיפוס נכשל");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-card rounded-3xl border border-primary/10 shadow-sm p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium text-primary text-sm min-w-0">{row.label}</div>
        <div className="flex flex-wrap gap-1.5">
          {inactive && (
            <span className="text-[11px] bg-muted text-muted-foreground rounded-full px-2 py-0.5" title="לא נשמע כרגע בהתאם למצב התפריט הנוכחי (למעלה) — עריכה כאן עדיין נשמרת, לשימוש כשתחליפי מצב">
              לא בשימוש כרגע
            </span>
          )}
          {!row.isDefault && <span className="text-[11px] bg-blush/40 text-primary rounded-full px-2 py-0.5">מותאם אישית</span>}
        </div>
      </div>
      <Textarea
        dir="rtl"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={row.value.length > 200 ? 8 : 2}
        className="text-base sm:text-sm leading-relaxed"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">{draft.length} תווים</span>
        <div className="flex flex-wrap gap-2">
          {!row.isDefault && (
            <Button size="sm" variant="ghost" className="rounded-full gap-1.5" disabled={saving} onClick={reset}>
              <RotateCcw className="h-3.5 w-3.5" /> איפוס לברירת מחדל
            </Button>
          )}
          <Button size="sm" className="rounded-full gap-1.5" disabled={saving || !changed || !draft.trim()} onClick={save}>
            <Save className="h-3.5 w-3.5" /> שמירה
          </Button>
        </div>
      </div>
    </div>
  );
}

// The exact 1-5 keypad structure for "dtmf" menu mode — shown as
// documentation in the admin page (per explicit request: "שאני יוכל
// בניהול לבחור את זה ולראות את כל התהליך בניהול שיהיה ברור וטוב") so the
// whole flow is visible and reviewable without reading the code. Kept as
// one source of truth here; if the actual flow in api.yemot.ivr.ts ever
// changes, update this list to match.
const DTMF_MENU_STEPS: { key: string; title: string; detail: string }[] = [
  {
    key: "2",
    title: "2 — הזמנת סטודיו ושריון",
    detail:
      'קודם משמיע את מחירון הסטודיו ("תשובה קצרה — השכרת סטודיו" למטה — אפשר לערוך שם), ואז עובר לתהליך השריון הקבוע (אותו תהליך כמו "תהליך הזמנה קבוע — בהקלדה" למטה): שם (בקול) → תאריך (הקשה, יום+חודש בלבד, בלי שנה) → שעה (הקשה, 24 שעות) → משך (הקשה, 1-6) → מייל (בקול, אפשר לדלג) → סיכום ואישור בהקשה. אם השעה תפוסה, הבוט מבקש שעה אחרת באותו תאריך במקום סתם להיכשל.',
  },
  { key: "5", title: "5 — השכרת אביזרים", detail: "משמיע את פרטי השכרת האביזרים (הטקסט למטה), וחוזר לתפריט הראשי." },
  { key: "3", title: "3 — דרכי הגעה", detail: "משמיע את דרכי ההגעה (הטקסט למטה), וחוזר לתפריט הראשי." },
  { key: "4", title: "4 — הדרכה לשימוש בסטודיו", detail: "משמיע את ההדרכה המלאה (הטקסט למטה), וחוזר לתפריט הראשי." },
  {
    key: "1",
    title: "1 — השארת הודעה",
    detail: 'מבקש להגיד את ההודעה (בקול), ואז — במקום להסתמך על זיהוי שקט — מבקש אישור בהקשה: 1 לאישור ושליחה (ואז נשמע "המייל נשלח בהצלחה"), 2 להקליט מחדש.',
  },
  {
    key: "6",
    title: "6 — שמיעת הודעות אישיות",
    detail:
      "משמיע הודעה אישית שממתינה למספר שממנו מתקשרים (אותה תיבת הודעה שדף התבנית האוטומטי כותב אליה — למשל תזכורת/אישור הזמנה — ושכבר מושמעת פעם אחת אוטומטית בתחילת השיחה אם יש כזו). אם אין הודעה ממתינה, אומר את זה בפירוש. במקרה אחד או שני, חוזר לתפריט הראשי.",
  },
  {
    key: "9",
    title: "9 — מעבר לבוט בבינה מלאכותית",
    detail: "יוצא מתפריט ההקשות ועובר לשיחה חופשית עם הבוט (בדיוק כמו מצב תפריט \"בינה מלאכותית\") — אפשר לשאול כל שאלה או לבקש לשריין תור, וממשיך כך עד סוף השיחה.",
  },
];

function MenuModeCard() {
  const qc = useQueryClient();
  const fetchMode = useServerFn(getVoiceMenuMode);
  const doSetMode = useServerFn(setVoiceMenuMode);
  const q = useQuery({ queryKey: ["admin-voice-menu-mode"], queryFn: () => fetchMode({}) });
  const [saving, setSaving] = useState(false);
  const mode = q.data ?? "ai";

  const choose = async (next: "ai" | "fixed" | "dtmf") => {
    if (next === mode || saving) return;
    setSaving(true);
    try {
      await doSetMode({ data: { mode: next } });
      const label = next === "ai" ? "תשובות חכמות מהבינה" : next === "fixed" ? "תפריט קבוע" : "תפריט הקשות (בלי זיהוי דיבור בכלל)";
      toast.success(`עבר למצב: ${label}`);
      qc.invalidateQueries({ queryKey: ["admin-voice-menu-mode"] });
    } catch (e: any) {
      toast.error(e?.message ?? "השמירה נכשלה");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-card rounded-3xl border border-primary/10 shadow-sm p-5 space-y-3">
      <div className="font-display text-lg leading-tight text-primary">איך הבוט עונה אחרי הברכה הפותחת</div>
      <div className="grid sm:grid-cols-3 gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("ai")}
          className={`text-right rounded-2xl border p-4 transition-colors ${
            mode === "ai" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
            <Sparkles className="h-4 w-4 text-blush-deep" /> תשובות חכמות מהבינה (ברירת מחדל)
          </div>
          <p className="text-xs text-muted-foreground">
            כל שאלה — כולל השכרת סטודיו, אביזרים, דרכי הגעה והדרכה — נענית ישירות ע"י הבינה, בלי תפריט קבוע. יותר טבעי, אבל כל תשובה עוברת דרך הבינה.
          </p>
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("fixed")}
          className={`text-right rounded-2xl border p-4 transition-colors ${
            mode === "fixed" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
            <ListChecks className="h-4 w-4 text-blush-deep" /> תפריט קבוע (מילות מפתח בקול)
          </div>
          <p className="text-xs text-muted-foreground">
            שאלות נפוצות (הגעה, הדרכה, מחירון, השארת הודעה) נענות מיידית מהטקסטים למטה — בלי הבינה בכלל, אבל עדיין דורש שהבוט יזהה מה נאמר.
          </p>
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("dtmf")}
          className={`text-right rounded-2xl border p-4 transition-colors ${
            mode === "dtmf" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
            <Keyboard className="h-4 w-4 text-blush-deep" /> תפריט הקשות בלבד
          </div>
          <p className="text-xs text-muted-foreground">
            כל התפריט הראשי (1-5) מוקש במקלדת הטלפון — בלי זיהוי דיבור בכלל בשלב הזה. הכי אמין למי שסובלת מ"לא מזהה דיבור" חוזר.
          </p>
        </button>
      </div>
      {q.isLoading && <p className="text-xs text-muted-foreground">טוען מצב נוכחי…</p>}

      {mode === "dtmf" && (
        <div className="mt-2 rounded-2xl bg-cream/60 border border-primary/10 p-4 space-y-3">
          <div className="text-sm font-medium text-primary">מבנה תפריט ההקשות — כל השלבים</div>
          {DTMF_MENU_STEPS.map((s) => (
            <div key={s.key} className="text-xs">
              <div className="font-medium text-foreground">{s.title}</div>
              <div className="text-muted-foreground mt-0.5">{s.detail}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BotVoiceGenderCard() {
  const qc = useQueryClient();
  const fetchGender = useServerFn(getBotVoiceGender);
  const doSetGender = useServerFn(setBotVoiceGender);
  const q = useQuery({ queryKey: ["admin-bot-voice-gender"], queryFn: () => fetchGender({}) });
  const [saving, setSaving] = useState(false);
  const gender = q.data ?? "female";

  const choose = async (next: "male" | "female") => {
    if (next === gender || saving) return;
    setSaving(true);
    try {
      await doSetGender({ data: { gender: next } });
      toast.success("נשמר — הבוט ידבר על עצמו בלשון הזו כבר בשיחה הבאה");
      qc.invalidateQueries({ queryKey: ["admin-bot-voice-gender"] });
    } catch (e: any) {
      toast.error(e?.message ?? "השמירה נכשלה");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-card rounded-3xl border border-primary/10 shadow-sm p-5 space-y-3">
      <div className="flex items-center gap-2 font-display text-lg leading-tight text-primary">
        <VenusAndMars className="h-4 w-4 text-blush-deep" /> באיזו לשון הבוט מדבר על עצמו
      </div>
      <p className="text-xs text-muted-foreground">
        קובע רק את הניסוח הדקדוקי (זכר/נקבה) שהבוט משתמש בו כשהוא מתאר את עצמו — למשל "בודקת" מול "בודק", "מצטערת" מול "מצטער". זה{" "}
        <strong>לא</strong> משנה איך הקול עצמו נשמע (גבוה/נמוך, "כמו גבר/אישה") — הצליל של הקול הוא הגדרה של ימות המשיח עצמה, לא של האתר, ואם הוא
        משתנה תוך כדי שיחה זה צריך להיבדק שם, מול התמיכה של ימות. עד עכשיו הניסוח לא היה עקבי (חלק מההנחיות לבינה היו כתובות בלשון זכר וחלק בלשון
        נקבה בערבוביה) — זה תוקן, וברירת המחדל היא לשון נקבה.
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("female")}
          className={`text-right rounded-2xl border p-4 transition-colors ${
            gender === "female" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
            <UserRound className="h-4 w-4 text-blush-deep" /> לשון נקבה (ברירת מחדל)
          </div>
          <p className="text-xs text-muted-foreground">"אני בודקת", "אני מצטערת", "שמרתי לך"</p>
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("male")}
          className={`text-right rounded-2xl border p-4 transition-colors ${
            gender === "male" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
            <User className="h-4 w-4 text-blush-deep" /> לשון זכר
          </div>
          <p className="text-xs text-muted-foreground">"אני בודק", "אני מצטער", "שמרתי לך"</p>
        </button>
      </div>
      {q.isLoading && <p className="text-xs text-muted-foreground">טוען מצב נוכחי…</p>}
    </div>
  );
}

// ---- Recorded phrases (Emma / Asaf recordings with soft background music) ----
// See src/lib/voice-audio.ts. Off by default. "owner" = only the owner's two
// numbers hear the recordings, so a real test call is possible before everyone
// does. The files live on this site (/voice-prompts/) and are uploaded to the
// Yemot system with the upload buttons below.
function VoiceAudioCard() {
  const qc = useQueryClient();
  const fetchSettings = useServerFn(getVoiceAudioSettings);
  const doSave = useServerFn(setVoiceAudioSettings);
  const doUpload = useServerFn(uploadVoiceAudioToYemot);
  const q = useQuery({ queryKey: ["admin-voice-audio"], queryFn: () => fetchSettings({}) });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"female" | "male" | "alma" | "maya" | null>(null);
  const [progress, setProgress] = useState("");
  const [failures, setFailures] = useState<VoiceAudioUploadResult[]>([]);
  const [prefix, setPrefix] = useState<string | null>(null);
  const [ext, setExt] = useState<string | null>(null);

  const mode = q.data?.mode ?? "off";
  const voice = q.data?.voice ?? "female";
  const prefixValue = prefix ?? q.data?.prefix ?? "";
  const extValue = ext ?? q.data?.ext ?? "";

  const save = async (next: Partial<{ mode: "off" | "owner" | "on"; voice: "female" | "male" | "alma" | "maya" }>) => {
    if (saving || !q.data) return;
    setSaving(true);
    try {
      await doSave({ data: { mode: next.mode ?? mode, voice: next.voice ?? voice, prefix: prefixValue.trim(), ext: extValue.trim() } });
      toast.success("נשמר — נכנס לתוקף בשיחה הבאה");
      qc.invalidateQueries({ queryKey: ["admin-voice-audio"] });
    } catch (e: any) {
      toast.error(e?.message ?? "השמירה נכשלה");
    } finally {
      setSaving(false);
    }
  };

  const upload = async (which: "female" | "male" | "alma" | "maya") => {
    if (uploading || !q.data) return;
    setUploading(which);
    setFailures([]);
    const bad: VoiceAudioUploadResult[] = [];
    let done = 0;
    try {
      // The temporary lost-phone notice exists in Maya only; the other voices have no such file to upload.
      const keys = q.data.keys.filter((k) => which === "maya" || !VOICE_AUDIO_MAYA_ONLY_KEYS.includes(k));
      for (const key of keys) {
        setProgress(`מעלה ${done + 1} מתוך ${keys.length}…`);
        const r = await doUpload({ data: { key, voice: which } });
        if (!r.ok) bad.push(r);
        done += 1;
      }
      setFailures(bad);
      if (bad.length === 0) toast.success(`כל ${done} ההקלטות הועלו לימות`);
      else toast.error(`${bad.length} קבצים לא עלו — הפירוט מתחת לכפתורים`);
    } catch (e: any) {
      toast.error(e?.message ?? "ההעלאה נכשלה");
    } finally {
      setUploading(null);
      setProgress("");
    }
  };

  const modeBtn = (value: "off" | "owner" | "on", title: string, text: string) => (
    <button
      type="button"
      disabled={saving || q.isLoading}
      onClick={() => save({ mode: value })}
      className={`text-right rounded-2xl border p-4 transition-colors ${mode === value ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"}`}
    >
      <div className="text-sm font-medium text-primary mb-1">{title}</div>
      <p className="text-xs text-muted-foreground">{text}</p>
    </button>
  );

  return (
    <div className="bg-card rounded-3xl border border-primary/10 shadow-sm p-5 space-y-3">
      <div className="flex items-center gap-2 font-display text-lg leading-tight text-primary">
        <Volume2 className="h-4 w-4 text-blush-deep" /> הקלטות במקום הקראה של ימות
      </div>
      <p className="text-xs text-muted-foreground">
        קבצי שמע מוקלטים (קול איכותי עם מנגינה שקטה ברקע) במקום ההקראה של ימות המשיח. כל עוד זה כבוי — שום דבר לא משתנה. כשהמצב פעיל, נוסחי ההודעות
        הם הנוסחים שהוקלטו, ושינוי מלל כאן לא ישנה את מה שנשמע. טקסט דינמי (שם המתקשרת, הודעה אישית, תשובות הבינה) נשאר בהקראה של ימות.
      </p>

      <div className="space-y-1.5">
        <div className="text-xs font-medium text-primary">מצב</div>
        <div className="grid sm:grid-cols-3 gap-3">
          {modeBtn("off", "כבוי (ברירת מחדל)", "כולם שומעים את ההקראה של ימות, כמו היום")}
          {modeBtn("owner", "בדיקה — רק אצלי", "רק שני המספרים של הבעלים שומעים את ההקלטות. מתאים לשיחת ניסיון")}
          {modeBtn("on", "פעיל לכולם", "כל המתקשרות שומעות את ההקלטות")}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-medium text-primary">הקול</div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            disabled={saving || q.isLoading}
            onClick={() => save({ voice: "female" })}
            className={`text-right rounded-2xl border p-4 transition-colors ${voice === "female" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"}`}
          >
            <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
              <UserRound className="h-4 w-4 text-blush-deep" /> קול אישה (Emma)
            </div>
          </button>
          <button
            type="button"
            disabled={saving || q.isLoading}
            onClick={() => save({ voice: "male" })}
            className={`text-right rounded-2xl border p-4 transition-colors ${voice === "male" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"}`}
          >
            <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
              <User className="h-4 w-4 text-blush-deep" /> קול גבר (אסף)
            </div>
          </button>
          <button
            type="button"
            disabled={saving || q.isLoading}
            onClick={() => save({ voice: "alma" })}
            className={`text-right rounded-2xl border p-4 transition-colors ${voice === "alma" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"}`}
          >
            <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
              <UserRound className="h-4 w-4 text-blush-deep" /> קול אישה שנייה (Alma)
            </div>
          </button>
          <button
            type="button"
            disabled={saving || q.isLoading}
            onClick={() => save({ voice: "maya" })}
            className={`text-right rounded-2xl border p-4 transition-colors ${voice === "maya" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"}`}
          >
            <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
              <UserRound className="h-4 w-4 text-blush-deep" /> קול אישה צעירה (מאיה)
            </div>
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-medium text-primary">העלאת ההקלטות לימות</div>
        <p className="text-xs text-muted-foreground">
          מעלה את הקבצים מהאתר אל מערכת ימות (לשורש המערכת, בשם sbp_...). דורש שהאתר פורסם עם הקבצים. אפשר להעלות שוב בכל זמן.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="rounded-full" disabled={!!uploading || q.isLoading} onClick={() => upload("female")}>
            {uploading === "female" ? progress || "מעלה…" : "העלאת קול אישה"}
          </Button>
          <Button size="sm" variant="outline" className="rounded-full" disabled={!!uploading || q.isLoading} onClick={() => upload("male")}>
            {uploading === "male" ? progress || "מעלה…" : "העלאת קול גבר"}
          </Button>
          <Button size="sm" variant="outline" className="rounded-full" disabled={!!uploading || q.isLoading} onClick={() => upload("alma")}>
            {uploading === "alma" ? progress || "מעלה…" : "העלאת קול Alma"}
          </Button>
          <Button size="sm" variant="outline" className="rounded-full" disabled={!!uploading || q.isLoading} onClick={() => upload("maya")}>
            {uploading === "maya" ? progress || "מעלה…" : "העלאת קול מאיה"}
          </Button>
        </div>
        {failures.length > 0 && (
          <ul className="text-xs text-red-700 space-y-0.5 pt-1">
            {failures.slice(0, 8).map((f) => (
              <li key={f.key}>
                {f.key}: {f.message}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-medium text-primary">הגדרה מתקדמת — איך מפנים לקובץ בימות</div>
        <p className="text-xs text-muted-foreground">
          ההפניה לקובץ נשלחת כ-f-&lt;קידומת&gt;sbp_שם&lt;סיומת&gt;. ברירת המחדל (שדות ריקים) מפנה לשם הקובץ בשורש. אם בשיחת הניסיון נשמעת שתיקה, אפשר לנסות
          קידומת "/" או סיומת ".wav" — בלי צורך בפרסום מחדש.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Input dir="ltr" className="w-28" placeholder="קידומת" value={prefixValue} onChange={(e) => setPrefix(e.target.value)} />
          <Input dir="ltr" className="w-28" placeholder="סיומת" value={extValue} onChange={(e) => setExt(e.target.value)} />
          <Button size="sm" variant="outline" className="rounded-full" disabled={saving || q.isLoading} onClick={() => save({})}>
            שמירה
          </Button>
        </div>
      </div>
      {q.isLoading && <p className="text-xs text-muted-foreground">טוען מצב נוכחי…</p>}
    </div>
  );
}

function ThinkingFillerCard() {
  const qc = useQueryClient();
  const fetchMode = useServerFn(getThinkingFillerEnabled);
  const doSetMode = useServerFn(setThinkingFillerEnabled);
  const fetchMusicId = useServerFn(getThinkingFillerMusicId);
  const doSetMusicId = useServerFn(setThinkingFillerMusicId);
  const q = useQuery({ queryKey: ["admin-thinking-filler"], queryFn: () => fetchMode({}) });
  const musicQ = useQuery({ queryKey: ["admin-thinking-filler-music"], queryFn: () => fetchMusicId({}) });
  const [saving, setSaving] = useState(false);
  const [musicDraft, setMusicDraft] = useState<string | null>(null);
  const [savingMusic, setSavingMusic] = useState(false);
  const mode = q.data ?? "off";
  const musicId = musicDraft ?? musicQ.data ?? "";

  const choose = async (next: "on" | "off") => {
    if (next === mode || saving) return;
    setSaving(true);
    try {
      await doSetMode({ data: { mode: next } });
      toast.success(next === "on" ? "הופעל" : "כובה, חוזר לשקט עד שהתשובה מוכנה");
      qc.invalidateQueries({ queryKey: ["admin-thinking-filler"] });
    } catch (e: any) {
      toast.error(e?.message ?? "השמירה נכשלה");
    } finally {
      setSaving(false);
    }
  };

  const saveMusic = async () => {
    setSavingMusic(true);
    try {
      await doSetMusicId({ data: { musicId } });
      toast.success(musicId ? "נשמר — יתווסף צליל קצר לפני המילים" : "נשמר — בלי צליל, רק המילים");
      qc.invalidateQueries({ queryKey: ["admin-thinking-filler-music"] });
      setMusicDraft(null);
    } catch (e: any) {
      toast.error(e?.message ?? "השמירה נכשלה");
    } finally {
      setSavingMusic(false);
    }
  };

  return (
    <div className="bg-card rounded-3xl border border-primary/10 shadow-sm p-5 space-y-3">
      <div className="flex items-center gap-2 font-display text-lg leading-tight text-primary">
        <Timer className="h-4 w-4 text-blush-deep" /> מענה מיידי בזמן שהבינה "חושבת" (קו ימות המשיח בלבד)
      </div>
      <p className="text-xs text-muted-foreground">
        כשהבינה עונה (לא תפריט קבוע), היא לפעמים לוקחת כמה שניות — הלקוחה שומעת שקט מוחלט בזמן הזה, כי ימות לא אומר כלום עד שהתשובה
        המלאה מוכנה. במצב "מופעל", הבוט אומר מיד "רגע אחד..." (אפשר לערוך את הניסוח למטה, בשורה "מילת המתנה") ורק
        אחר כך ממשיך לתשובה האמיתית — כך שיש קול מיידי במקום שקט. <strong>הזמן הכולל עד לתשובה עצמה לא משתנה</strong>, רק השקט
        מתמלא. משפיע רק על קו ימות המשיח (בטלפון של Twilio אין שקט כזה מלכתחילה).
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("on")}
          className={`text-right rounded-2xl border p-4 transition-colors ${
            mode === "on" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
            <Timer className="h-4 w-4 text-blush-deep" /> מופעל
          </div>
          <p className="text-xs text-muted-foreground">אומר "רגע אחד..." מיד, לפני התשובה עצמה.</p>
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => choose("off")}
          className={`text-right rounded-2xl border p-4 transition-colors ${
            mode === "off" ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
            <TimerOff className="h-4 w-4 text-blush-deep" /> כבוי (ברירת מחדל)
          </div>
          <p className="text-xs text-muted-foreground">ההתנהגות הקודמת — שקט עד שהתשובה מוכנה.</p>
        </button>
      </div>
      {q.isLoading && <p className="text-xs text-muted-foreground">טוען מצב נוכחי…</p>}

      <div className="pt-3 border-t border-primary/10 space-y-2">
        <div className="flex items-center gap-2 text-xs font-medium text-primary">
          <Volume2 className="h-3.5 w-3.5 text-blush-deep" /> צליל/מוזיקה קצרה לפני "רגע אחד..." (אופציונלי)
        </div>
        <p className="text-xs text-muted-foreground">
          זה לא קובץ שאפשר להעלות מכאן — זה מזהה של קובץ מוזיקה/צליל שכבר קיים <strong>במערכת ימות המשיח עצמה</strong> (בממשק
          הניהול של ימות, תחת קבצי מערכת/מוזיקה — לא באתר הזה). אם יש לך מזהה כזה, אפשר להדביק אותו כאן כדי שיתווסף צליל קצר לפני
          המילים. אם לא בטוחים או שאין — עדיף להשאיר ריק, כדי לא לגרום לרעש לא צפוי בשיחה אמיתית.
        </p>
        <div className="flex flex-wrap gap-2">
          <Input
            dir="ltr"
            placeholder="למשל: 1 (ריק = בלי צליל)"
            value={musicId}
            onChange={(e) => setMusicDraft(e.target.value)}
            className="text-base sm:text-sm flex-1 min-w-[10rem]"
          />
          <Button size="sm" className="rounded-full gap-1.5 shrink-0" disabled={savingMusic || musicQ.isLoading} onClick={saveMusic}>
            <Save className="h-3.5 w-3.5" /> שמירה
          </Button>
        </div>
      </div>
    </div>
  );
}

const NB_MODE_OPTIONS: Array<{ value: "off" | "speech" | "dtmf"; icon: typeof PhoneCall; title: string; desc: string }> = [
  { value: "off", icon: MicOff, title: "כבוי", desc: 'אם הבינה נכשלת שוב ושוב, או שנאמר "הזמנת סטודיו" במצב תפריט קבוע — חוזר להתנהגות הקודמת (הצעה להשאיר הודעה / המתנה לבינה), בלי תהליך שריון עצמאי.' },
  { value: "speech", icon: PhoneCall, title: "בדיבור (ברירת מחדל)", desc: "כל שאלה (תאריך, שעה, משך, מייל) נענית בקול חופשי, ומפוענחת לפי מילות מפתח." },
  { value: "dtmf", icon: Keyboard, title: "בהקלדה במקלדת הטלפון", desc: "תאריך/שעה/משך/אישור סופי מוקשים במקלדת — פורמט תאריך: יום חודש שנה (8 ספרות). פורמט שעה: 24 שעות (4 ספרות). שם ומייל עדיין בקול." },
];

function NoAiBookingCard() {
  const qc = useQueryClient();
  const fetchMode = useServerFn(getNoAiBookingMode);
  const doSetMode = useServerFn(setNoAiBookingMode);
  const q = useQuery({ queryKey: ["admin-noai-booking-mode"], queryFn: () => fetchMode({}) });
  const [saving, setSaving] = useState(false);
  const mode = q.data ?? "speech";

  const choose = async (next: "off" | "speech" | "dtmf") => {
    if (next === mode || saving) return;
    setSaving(true);
    try {
      await doSetMode({ data: { mode: next } });
      toast.success("נשמר");
      qc.invalidateQueries({ queryKey: ["admin-noai-booking-mode"] });
    } catch (e: any) {
      toast.error(e?.message ?? "השמירה נכשלה");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-card rounded-3xl border border-primary/10 shadow-sm p-5 space-y-3">
      <div>
        <div className="flex items-center gap-2 font-display text-lg leading-tight text-primary">
          <PhoneCall className="h-4 w-4 text-blush-deep" /> שריון סטודיו בשאלות קבועות (בלי בינה בכלל)
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          מופעל אוטומטית: אם המתקשרת אומרת שהיא רוצה לשריין ובמצב "תפריט קבוע", או אם הבינה נכשלת שוב ושוב באמצע שיחה שנראית כמו הזמנה — הבוט עובר לשאול שם/תאריך/שעה/משך/מייל אחד אחרי השני ושומר שריון אמיתי, בלי לגעת בבינה בכלל.
        </p>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        {NB_MODE_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            disabled={saving}
            onClick={() => choose(opt.value)}
            className={`text-right rounded-2xl border p-4 transition-colors ${
              mode === opt.value ? "border-primary bg-primary/5" : "border-primary/10 hover:bg-cream"
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-medium text-primary mb-1">
              <opt.icon className="h-4 w-4 text-blush-deep" /> {opt.title}
            </div>
            <p className="text-xs text-muted-foreground">{opt.desc}</p>
          </button>
        ))}
      </div>
      {q.isLoading && <p className="text-xs text-muted-foreground">טוען מצב נוכחי…</p>}
    </div>
  );
}

const NB_STAGE_LABELS: Record<string, string> = {
  nb_name: "עצרה בשאלת השם",
  nb_date: "עצרה בשאלת התאריך",
  nb_ampm: "עצרה בשאלת בוקר/ערב",
  nb_time: "עצרה בשאלת השעה",
  nb_duration: "עצרה בשאלת משך הזמן",
  nb_email: "עצרה בשאלת המייל",
  nb_confirm: "עצרה באישור הסופי",
};

function draftSummary(draft: Record<string, unknown> | null): string {
  if (!draft) return "";
  const parts: string[] = [];
  if (draft.name) parts.push(`שם: ${draft.name}`);
  if (draft.date) parts.push(`תאריך: ${draft.date}`);
  if (draft.hour !== undefined && draft.hour !== null) parts.push(`שעה: ${String(draft.hour).padStart(2, "0")}:${String(draft.minute ?? 0).padStart(2, "0")}`);
  if (draft.slots) parts.push(`משך: ${(draft.slots as number) / 2} שעות`);
  if (draft.email) parts.push(`מייל: ${draft.email}`);
  return parts.join(" · ") || "עדיין לא נאסף מידע";
}

function NoAiBookingSessionsCard() {
  const fetchSessions = useServerFn(listNoAiBookingSessions);
  const q = useQuery({ queryKey: ["admin-noai-booking-sessions"], queryFn: () => fetchSessions({}) });
  const rows = (q.data ?? []) as NoAiBookingSessionRow[];
  const inProgress = rows.filter((r) => r.stage.startsWith("nb_"));
  const finished = rows.filter((r) => !r.stage.startsWith("nb_"));

  return (
    <div className="bg-card rounded-3xl border border-primary/10 shadow-sm p-5 space-y-3">
      <div className="flex items-center gap-2 font-display text-lg leading-tight text-primary">
        <CalendarCheck2 className="h-4 w-4 text-blush-deep" /> שיחות בתהליך השריון הקבוע — 50 האחרונות
      </div>
      <p className="text-xs text-muted-foreground">
        שריון שהושלם בהצלחה נראה כרגיל ברשימת ההזמנות. הרשימה הזו נועדה לאתר מי התחילה תהליך ולא סיימה (למשל נתקעה על שאלה) — שווה חזרה טלפונית.
      </p>
      {q.isLoading && <p className="text-xs text-muted-foreground">טוען…</p>}
      {!q.isLoading && rows.length === 0 && <EmptyState icon={CalendarCheck2} title="אין עדיין שיחות דרך התהליך הזה." />}
      {inProgress.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-medium text-blush-deep">באמצע התהליך / לא הושלם ({inProgress.length})</div>
          {inProgress.map((r) => (
            <div key={r.callSid} className="rounded-2xl border border-blush/40 bg-blush/10 p-3.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span dir="ltr" className="font-medium text-primary">{r.phone || "מספר לא ידוע"}</span>
                <span className="text-muted-foreground">{new Date(r.updatedAt).toLocaleString("he-IL")}</span>
              </div>
              <div className="text-muted-foreground">{NB_STAGE_LABELS[r.stage] ?? r.stage}</div>
              <div className="text-muted-foreground">{draftSummary(r.draft)}</div>
            </div>
          ))}
        </div>
      )}
      {finished.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-medium text-muted-foreground">יצאו מהתהליך (הושלם/בוטל) ({finished.length})</div>
          {finished.map((r) => (
            <div key={r.callSid} className="rounded-2xl border border-primary/10 bg-cream/30 p-3.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span dir="ltr" className="font-medium text-primary">{r.phone || "מספר לא ידוע"}</span>
                <span className="text-muted-foreground">{new Date(r.updatedAt).toLocaleString("he-IL")}</span>
              </div>
              <div className="text-muted-foreground">{draftSummary(r.draft)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function VoiceBotTextAdmin() {
  const fetchPhrases = useServerFn(listVoiceBotPhrases);
  const fetchMode = useServerFn(getVoiceMenuMode);
  const q = useQuery({ queryKey: ["admin-voice-bot-phrases"], queryFn: () => fetchPhrases({}) });
  // Same queryKey as MenuModeCard's own query — React Query dedupes/shares
  // the cache, so this doesn't cost a second network round trip.
  const modeQ = useQuery({ queryKey: ["admin-voice-menu-mode"], queryFn: () => fetchMode({}) });
  const rows = (q.data ?? []) as VoiceBotPhraseRow[];
  const menuMode = modeQ.data ?? "ai";

  return (
    <div className="space-y-6 max-w-2xl">
      <AdminPageHeader
        icon={Mic}
        eyebrow="הבוטים"
        title="מלל בוט הטלפון"
        description="כל מה שהבוט הקולי (שני הקווים) אומר בקול, מילה במילה. עריכה כאן משנה מיד מה שנשמע בשיחה הבאה — בלי צורך בפריסה מחדש. הניקוד (הסימנים מעל ומתחת לאותיות) עוזר להקראה נכונה — עדיף לא למחוק אותו כשעורכים."
      />

      <div className="space-y-4">
        <div className="pt-1">
          <h3 className="font-display text-xl text-primary">אפשרויות התנהגות הבוט</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">ארבע הגדרות נפרדות — כל אחת עומדת בפני עצמה, בכרטיס משלה, עם הסבר מלא מתחת לאפשרויות.</p>
        </div>
        <MenuModeCard />
        <NoAiBookingCard />
        <BotVoiceGenderCard />
        <ThinkingFillerCard />
        <VoiceAudioCard />
      </div>

      <NoAiBookingSessionsCard />

      <div className="space-y-4">
        <div className="pt-1">
          <h3 className="font-display text-xl text-primary">כל משפט שהבוט אומר (לעריכה חופשית)</h3>
        </div>
        {rows.map((row) => (
          // Remount whenever the resolved value changes (after a save or
          // reset elsewhere/refetch) so local draft state can't go stale.
          <PhraseCard key={`${row.key}:${row.value}`} row={row} menuMode={menuMode} />
        ))}
        {q.isLoading && <p className="text-sm text-muted-foreground text-center py-10">טוען…</p>}
      </div>
    </div>
  );
}
