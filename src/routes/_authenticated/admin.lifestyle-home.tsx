// "סטודיו לייפסטייל" (/admin/lifestyle-home): everything about the lifestyle-studio page in one place.
//  - the four switches (master + house page / video / colours): the way to bring the site back to how it was, as a whole or by parts
//  - the content of the public page: texts, corners with photos, prices (with a live quote), video, FAQ, gallery
//  - each area has its own save and its own "restore default"; one more button restores everything
// The content is stored as one JSON string in app_settings (see lifestyle-home.ts); the switches are in the options center.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ExternalLink,
  House,
  ImagePlus,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AdminCard, AdminPageHeader } from "@/components/admin/AdminUI";
import { supabase } from "@/integrations/supabase/client";
import { toSiteMediaUrl } from "@/lib/media-url";
import { heError } from "@/lib/he-errors";
import { SITE_OPTIONS_QUERY_KEY, useSiteOptions } from "@/lib/use-site-options";
import { saveSiteOptions } from "@/lib/site-options.functions";
import { ALL_OPTION_ITEMS, isOptionOn } from "@/lib/site-options";
import {
  getLifestyleHomeState,
  resetLifestyleHome,
  resetLifestyleSection,
  saveLifestyleHome,
} from "@/lib/lifestyle-home.functions";
import {
  LIFESTYLE_OPTION,
  LIFESTYLE_SECTIONS,
  halfHoursLabel,
  quoteLifestyle,
  safeMediaUrl,
  sanitizeLifestyleHome,
  type LifestyleCorner,
  type LifestyleHomeConfig,
  type LifestylePricing,
  type LifestyleSection,
} from "@/lib/lifestyle-home";

export const Route = createFileRoute("/_authenticated/admin/lifestyle-home")({
  component: LifestyleHomeAdminPage,
});

const STATE_KEY = ["lifestyle-home-admin"] as const;

/** The photos that came with the page (public/lifestyle/photos), offered in the "from the library" tab. */
const LIBRARY = [
  "piano-1", "piano-2", "family-table", "sofa-1", "sofa-2-crop", "sofa-3", "family-floor", "curtain-1", "curtain-2",
  "pouf-baby", "balcony-2-crop", "balcony-1", "bed-siblings", "bed-sister", "details-1", "family-shoulders",
].map((n) => `/lifestyle/photos/${n}.jpg`);
const thumbOf = (url: string) => (url.startsWith("/lifestyle/photos/") ? url.replace("/lifestyle/photos/", "/lifestyle/thumbs/") : url);

const inputCls = "h-10 text-base";
const labelCls = "mb-1 block text-xs font-medium text-muted-foreground";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pickKeys = (c: LifestyleHomeConfig, keys: (keyof LifestyleHomeConfig)[]) => Object.fromEntries(keys.map((k) => [k, c[k]]));

// ---------- uploading ----------

/** Shrinks a photo to at most 1800px (JPEG) before upload. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.86));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** Uploads a photo from the device and returns an address on the site's own domain (works behind NetFree). */
async function uploadPhoto(file: File): Promise<string> {
  const blob = await shrink(file);
  const path = `pages/lifestyle-${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from("items").upload(path, blob, { upsert: false, contentType: "image/jpeg" });
  if (error) throw error;
  const { data, error: signErr } = await supabase.storage.from("items").createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
  if (signErr || !data?.signedUrl) throw signErr ?? new Error("שגיאה ביצירת קישור לתמונה");
  const url = safeMediaUrl(toSiteMediaUrl(data.signedUrl));
  if (!url) throw new Error("כתובת התמונה לא תקינה");
  return url;
}

// ---------- small pieces ----------

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

function NumField({ label, value, onChange, suffix }: { label: string; value: number; onChange: (n: number) => void; suffix?: string }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
          className={`${inputCls} w-28`}
        />
        {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
      </div>
    </Field>
  );
}

function SectionCard({
  section,
  description,
  dirty,
  busy,
  onSave,
  onReset,
  children,
}: {
  section: LifestyleSection;
  description?: string;
  dirty: boolean;
  busy: boolean;
  onSave: () => void;
  onReset: () => void;
  children: React.ReactNode;
}) {
  return (
    <AdminCard
      title={LIFESTYLE_SECTIONS[section].label}
      description={description}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {dirty && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">יש שינויים שלא נשמרו</span>}
          <Button size="sm" onClick={onSave} disabled={!dirty || busy} className="gap-1.5">
            <Save className="h-4 w-4" /> שמירה
          </Button>
          <Button size="sm" variant="outline" onClick={onReset} disabled={busy} className="gap-1.5">
            <RotateCcw className="h-4 w-4" /> שחזור ברירת מחדל
          </Button>
        </div>
      }
    >
      <div className="space-y-4">{children}</div>
    </AdminCard>
  );
}

/** A reorderable list of photos with "add from the library / from the device / by address". */
function PhotoListEditor({ photos, onChange, max = 24 }: { photos: string[]; onChange: (p: string[]) => void; max?: number }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const add = (list: string[]) => {
    const next = [...photos];
    for (const u of list) if (u && !next.includes(u) && next.length < max) next.push(u);
    onChange(next);
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= photos.length) return;
    const next = [...photos];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const makeCover = (i: number) => {
    if (i === 0) return;
    const next = [...photos];
    const [p] = next.splice(i, 1);
    next.unshift(p);
    onChange(next);
  };
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const added: string[] = [];
    for (const f of Array.from(files)) {
      try {
        added.push(await uploadPhoto(f));
      } catch (e) {
        toast.error(`${f.name}: ${heError(e, "ההעלאה נכשלה")}`);
      }
    }
    if (added.length) {
      add(added);
      toast.success(`הועלו ${added.length} תמונות`);
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
  };
  const addUrl = () => {
    const u = safeMediaUrl(url);
    if (!u) return toast.error("הכתובת חייבת להתחיל ב-https:// או להיות כתובת באתר (מתחילה ב-/)");
    add([u]);
    setUrl("");
  };

  return (
    <div>
      {photos.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">אין עדיין תמונות</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {photos.map((p, i) => (
            <li key={p} className="overflow-hidden rounded-xl border bg-background">
              <div className="relative">
                <img src={thumbOf(p)} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" />
                {i === 0 && <span className="absolute start-1.5 top-1.5 rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground">תמונה ראשית</span>}
              </div>
              <div className="flex items-center justify-between gap-1 p-1">
                <div className="flex">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} title="הקדמה" aria-label="הקדמה" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-30">
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === photos.length - 1} title="הוזזה אחורה" aria-label="הוזזה אחורה" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-30">
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex">
                  <button type="button" onClick={() => makeCover(i)} disabled={i === 0} title="הפיכה לתמונה הראשית" aria-label="הפיכה לתמונה הראשית" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-30">
                    <Star className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => onChange(photos.filter((x) => x !== p))} title="הסרה" aria-label="הסרה" className="grid h-9 w-9 place-items-center rounded-lg text-destructive hover:bg-destructive/10">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen((v) => !v)} className="gap-1.5">
          <ImagePlus className="h-4 w-4" /> הוספת תמונה
        </Button>
        {open && (
          <div className="mt-3 space-y-4 rounded-2xl border bg-muted/30 p-3">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">מהספרייה של סטודיו לייפסטייל (לחיצה מוסיפה)</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                {LIBRARY.map((p) => {
                  const used = photos.includes(p);
                  return (
                    <button key={p} type="button" disabled={used} onClick={() => add([p])} className="relative overflow-hidden rounded-lg border bg-background disabled:opacity-40" aria-label="הוספת התמונה">
                      <img src={thumbOf(p)} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                      {used && <span className="absolute inset-0 grid place-items-center bg-black/30 text-xs text-white">נוספה</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()} className="gap-1.5">
                <Upload className="h-4 w-4" /> {busy ? "מעלה…" : "העלאה מהמכשיר"}
              </Button>
              <div className="flex min-w-[220px] flex-1 items-center gap-2">
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="או כתובת תמונה (https://…)" dir="ltr" className={inputCls} />
                <Button type="button" size="sm" variant="secondary" onClick={addUrl}>
                  הוספה
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- switches ----------

const SWITCH_KEYS = [LIFESTYLE_OPTION.master, LIFESTYLE_OPTION.house, LIFESTYLE_OPTION.video, LIFESTYLE_OPTION.tint] as const;

function SwitchesCard() {
  const qc = useQueryClient();
  const { options, isLoading } = useSiteOptions();
  const save = useServerFn(saveSiteOptions);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const masterOn = isOptionOn(options, LIFESTYLE_OPTION.master);

  const toggle = async (key: string, value: boolean) => {
    setBusyKey(key);
    try {
      // `options` holds only what was saved so far, so every other switch of the options center stays exactly as it is.
      await save({ data: { options: { ...options, [key]: value } } });
      await qc.invalidateQueries({ queryKey: SITE_OPTIONS_QUERY_KEY });
      toast.success(value ? "הופעל" : "כובה");
    } catch (e) {
      toast.error(heError(e, "השמירה נכשלה"));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <AdminCard
      title="מצב השינויים"
      icon={SlidersHorizontal}
      description="כאן מחזירים את האתר למצב הקודם: את הכול בלחיצה אחת במתג הראשי, או חלק אחד בלבד. שום תוכן לא נמחק כשמכבים."
      actions={
        <Link to="/admin/options" className="text-sm text-primary underline underline-offset-4">
          מרכז האפשרויות
        </Link>
      }
    >
      <ul className="divide-y">
        {SWITCH_KEYS.map((key) => {
          const item = ALL_OPTION_ITEMS.find((i) => i.key === key);
          if (!item) return null;
          const own = isOptionOn(options, key);
          const effective = key === LIFESTYLE_OPTION.master ? own : own && masterOn;
          return (
            <li key={key} className={`flex items-start justify-between gap-4 py-3 ${key === LIFESTYLE_OPTION.master ? "" : "ps-3 sm:ps-6"}`}>
              <div className="min-w-0">
                <p className="font-medium">{item.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{item.hint}</p>
                {key !== LIFESTYLE_OPTION.master && own && !masterOn && (
                  <p className="mt-1 text-xs text-amber-700">המתג שלו דולק, אבל המתג הראשי כבוי, לכן זה כבוי באתר.</p>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-center gap-1">
                <Switch checked={own} disabled={isLoading || busyKey !== null} onCheckedChange={(v) => toggle(key, v)} aria-label={item.label} />
                <span className={`text-[11px] ${effective ? "text-forest" : "text-muted-foreground"}`}>{effective ? "פעיל באתר" : "כבוי באתר"}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </AdminCard>
  );
}

// ---------- the page ----------

function LifestyleHomeAdminPage() {
  const qc = useQueryClient();
  const getState = useServerFn(getLifestyleHomeState);
  const saveFn = useServerFn(saveLifestyleHome);
  const resetAllFn = useServerFn(resetLifestyleHome);
  const resetSectionFn = useServerFn(resetLifestyleSection);

  const state = useQuery({ queryKey: STATE_KEY, queryFn: () => getState(), staleTime: 0, refetchOnWindowFocus: false });
  const [saved, setSaved] = useState<LifestyleHomeConfig | null>(null);
  const [draft, setDraft] = useState<LifestyleHomeConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [openCorner, setOpenCorner] = useState<string | null>(null);

  useEffect(() => {
    if (state.data && !saved) {
      setSaved(state.data.config);
      setDraft(state.data.config);
    }
  }, [state.data, saved]);

  const set = <K extends keyof LifestyleHomeConfig>(key: K, value: LifestyleHomeConfig[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const dirtyOf = (s: LifestyleSection) => !!saved && !!draft && !same(pickKeys(draft, LIFESTYLE_SECTIONS[s].keys), pickKeys(saved, LIFESTYLE_SECTIONS[s].keys));
  const afterSave = () => qc.invalidateQueries({ queryKey: ["lifestyle-home"] });

  const saveSection = async (s: LifestyleSection) => {
    if (!saved || !draft) return;
    setBusy(true);
    try {
      // Only this area's keys are taken from the draft: edits waiting in the other areas are not saved by accident.
      const next = { ...saved, ...pickKeys(draft, LIFESTYLE_SECTIONS[s].keys) };
      const res = await saveFn({ data: { config: next } });
      setSaved(res.config);
      setDraft((d) => (d ? { ...d, ...pickKeys(res.config, LIFESTYLE_SECTIONS[s].keys) } : d));
      toast.success("נשמר");
      afterSave();
    } catch (e) {
      toast.error(heError(e, "השמירה נכשלה"));
    } finally {
      setBusy(false);
    }
  };

  const resetSection = async (s: LifestyleSection) => {
    if (!confirm(`לשחזר את "${LIFESTYLE_SECTIONS[s].label}" לברירת המחדל? מה שערכת באזור הזה יוחלף. שאר האזורים לא ישתנו.`)) return;
    setBusy(true);
    try {
      const res = await resetSectionFn({ data: { section: s } });
      setSaved(res.config);
      setDraft((d) => (d ? { ...d, ...pickKeys(res.config, LIFESTYLE_SECTIONS[s].keys) } : d));
      toast.success("שוחזר לברירת המחדל");
      afterSave();
    } catch (e) {
      toast.error(heError(e, "השחזור נכשל"));
    } finally {
      setBusy(false);
    }
  };

  const resetAll = async () => {
    if (!confirm("לשחזר את כל התוכן של עמוד סטודיו לייפסטייל לברירת המחדל (טקסטים, פינות, תמונות, מחירים, סרטון, שאלות)? המתגים לא ישתנו.")) return;
    setBusy(true);
    try {
      const res = await resetAllFn();
      setSaved(res.config);
      setDraft(res.config);
      toast.success("כל התוכן שוחזר לברירת המחדל");
      qc.invalidateQueries({ queryKey: STATE_KEY });
      afterSave();
    } catch (e) {
      toast.error(heError(e, "השחזור נכשל"));
    } finally {
      setBusy(false);
    }
  };

  const quotePricing = draft?.pricing;
  const [qHouse, setQHouse] = useState(1);
  const [qStudio, setQStudio] = useState(0);
  const quote = useMemo(() => (quotePricing ? quoteLifestyle(qHouse, qStudio, quotePricing) : null), [quotePricing, qHouse, qStudio]);

  const header = (
    <AdminPageHeader
      eyebrow="הזמנות ולקוחות"
      icon={House}
      title="סטודיו לייפסטייל"
      description="העמוד שמציג את סטודיו לייפסטייל להשכרה: הפינות, המחירים, הסרטון והזמנה. כאן עורכים הכול, ומחזירים למצב הקודם כולו או בחלקים."
      actions={
        <>
          <a href="/lifestyle-home" target="_blank" rel="noreferrer">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ExternalLink className="h-4 w-4" /> צפייה בעמוד
            </Button>
          </a>
          <Button variant="outline" size="sm" onClick={resetAll} disabled={busy || !draft} className="gap-1.5">
            <RotateCcw className="h-4 w-4" /> שחזור כל התוכן
          </Button>
        </>
      }
    />
  );

  if (state.isError)
    return (
      <div dir="rtl">
        {header}
        <p className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">לא הצלחנו לטעון את התוכן. אפשר לרענן את הדף.</p>
        <div className="mt-4">
          <SwitchesCard />
        </div>
      </div>
    );

  if (!draft || !saved)
    return (
      <div dir="rtl">
        {header}
        <div className="space-y-4">
          <SwitchesCard />
          <p className="text-sm text-muted-foreground">טוען…</p>
        </div>
      </div>
    );

  const updateCorner = (id: string, patch: Partial<LifestyleCorner>) => set("corners", draft.corners.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const moveCorner = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= draft.corners.length) return;
    const next = [...draft.corners];
    [next[i], next[j]] = [next[j], next[i]];
    set("corners", next);
  };
  const addCorner = () => {
    const id = `corner-${Date.now().toString(36)}`;
    set("corners", [...draft.corners, { id, name: "פינה חדשה", tagline: "", description: "", photos: [], visible: true }]);
    setOpenCorner(id);
  };
  const moveFaq = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= draft.faq.length) return;
    const next = [...draft.faq];
    [next[i], next[j]] = [next[j], next[i]];
    set("faq", next);
  };
  const clean = sanitizeLifestyleHome(draft);

  return (
    <div dir="rtl" className="space-y-5">
      {header}

      <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        שמות הפינות, התיאורים והשאלות הנפוצות הם ניסוח ראשוני לפי מה שנראה בתמונות, ומחיר חלק הסטודיו בשילוב הוא ברירת מחדל לפי מחירון הסטודיו (חצאי שעות באופן יחסי): מיכל צריכה לאשר אותם ולתקן כאן.
        {!state.data?.saved && " כרגע העמוד מציג את ברירות המחדל, ועוד לא נשמר שום שינוי."}
      </p>

      <SwitchesCard />

      <SectionCard section="texts" description="הכותרת הגדולה, השורה שמתחתיה, ההקדמה וכותרות אזור הפינות." dirty={dirtyOf("texts")} busy={busy} onSave={() => saveSection("texts")} onReset={() => resetSection("texts")}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="שורה קטנה מעל הכותרת">
            <Input value={draft.heroEyebrow} onChange={(e) => set("heroEyebrow", e.target.value)} maxLength={120} className={inputCls} />
          </Field>
          <Field label="כותרת ראשית">
            <Input value={draft.heroTitle} onChange={(e) => set("heroTitle", e.target.value)} maxLength={160} className={inputCls} />
          </Field>
        </div>
        <Field label="שורה מתחת לכותרת">
          <Textarea value={draft.heroSubtitle} onChange={(e) => set("heroSubtitle", e.target.value)} maxLength={400} rows={2} className="text-base" />
        </Field>
        <Field label="הקדמה">
          <Textarea value={draft.intro} onChange={(e) => set("intro", e.target.value)} maxLength={1200} rows={3} className="text-base" />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="כותרת אזור הפינות">
            <Input value={draft.cornersTitle} onChange={(e) => set("cornersTitle", e.target.value)} maxLength={120} className={inputCls} />
          </Field>
          <Field label="משפט פתיחה לפינות">
            <Input value={draft.cornersIntro} onChange={(e) => set("cornersIntro", e.target.value)} maxLength={400} className={inputCls} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        section="corners"
        description="כל פינה: שם, שורה קצרה, תיאור ותמונות. התמונה הראשונה היא התמונה הראשית של הפינה. אפשר להסתיר פינה בלי למחוק אותה."
        dirty={dirtyOf("corners")}
        busy={busy}
        onSave={() => saveSection("corners")}
        onReset={() => resetSection("corners")}
      >
        <ul className="space-y-3">
          {draft.corners.map((c, i) => {
            const open = openCorner === c.id;
            return (
              <li key={c.id} className={`rounded-2xl border ${c.visible ? "bg-background" : "bg-muted/40"}`}>
                <div className="flex items-center gap-2 p-2.5">
                  {c.photos[0] ? <img src={thumbOf(c.photos[0])} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><ImagePlus className="h-4 w-4" /></span>}
                  <button type="button" onClick={() => setOpenCorner(open ? null : c.id)} className="min-w-0 flex-1 text-start">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {c.photos.length} תמונות{c.visible ? "" : " · מוסתרת"}
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center">
                    <button type="button" onClick={() => moveCorner(i, -1)} disabled={i === 0} aria-label="הזזה למעלה" title="הזזה למעלה" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-muted disabled:opacity-30"><ChevronUp className="h-4 w-4" /></button>
                    <button type="button" onClick={() => moveCorner(i, 1)} disabled={i === draft.corners.length - 1} aria-label="הזזה למטה" title="הזזה למטה" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-muted disabled:opacity-30"><ChevronDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => updateCorner(c.id, { visible: !c.visible })} aria-label={c.visible ? "הסתרה" : "הצגה"} title={c.visible ? "הסתרה מהעמוד" : "הצגה בעמוד"} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-muted">
                      {c.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`למחוק את הפינה "${c.name}"? אפשר גם רק להסתיר אותה. המחיקה נשמרת רק אחרי לחיצה על "שמירה".`)) set("corners", draft.corners.filter((x) => x.id !== c.id));
                      }}
                      aria-label="מחיקה"
                      title="מחיקת הפינה"
                      className="grid h-10 w-10 place-items-center rounded-lg text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {open && (
                  <div className="space-y-4 border-t p-3">
                    <div className="grid gap-4 md:grid-cols-2">
                      <Field label="שם הפינה">
                        <Input value={c.name} onChange={(e) => updateCorner(c.id, { name: e.target.value })} maxLength={80} className={inputCls} />
                      </Field>
                      <Field label="שורה קצרה מתחת לשם">
                        <Input value={c.tagline} onChange={(e) => updateCorner(c.id, { tagline: e.target.value })} maxLength={160} className={inputCls} />
                      </Field>
                    </div>
                    <Field label="תיאור">
                      <Textarea value={c.description} onChange={(e) => updateCorner(c.id, { description: e.target.value })} maxLength={1200} rows={3} className="text-base" />
                    </Field>
                    <div>
                      <span className={labelCls}>תמונות הפינה</span>
                      <PhotoListEditor photos={c.photos} onChange={(photos) => updateCorner(c.id, { photos })} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {draft.corners.length < 12 && (
          <Button type="button" variant="outline" size="sm" onClick={addCorner} className="gap-1.5">
            <Plus className="h-4 w-4" /> הוספת פינה
          </Button>
        )}
      </SectionCard>

      <SectionCard
        section="pricing"
        description="המחירים שהלקוחות רואות והחישוב בטופס ההזמנה. המחיר נחשב מחדש בשרת מהערכים השמורים כאן."
        dirty={dirtyOf("pricing")}
        busy={busy}
        onSave={() => saveSection("pricing")}
        onReset={() => resetSection("pricing")}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <NumField label="סטודיו לייפסטייל: חצי שעה ראשונה" suffix="₪" value={draft.pricing.houseFirstHalfHour} onChange={(n) => set("pricing", { ...draft.pricing, houseFirstHalfHour: n })} />
          <NumField label="סטודיו לייפסטייל: כל חצי שעה נוספת" suffix="₪" value={draft.pricing.houseExtraHalfHour} onChange={(n) => set("pricing", { ...draft.pricing, houseExtraHalfHour: n })} />
          <NumField label="סטודיו לייפסטייל: שעה שלמה" suffix="₪" value={draft.pricing.houseHour} onChange={(n) => set("pricing", { ...draft.pricing, houseHour: n })} />
          <NumField label="שני הסטודיואים ביחד: לשעה" suffix="₪" value={draft.pricing.comboHour} onChange={(n) => set("pricing", { ...draft.pricing, comboHour: n })} />
          <NumField label="הסטודיו הקלאסי בלי מחיר שילוב: שעה ראשונה" suffix="₪" value={draft.pricing.studioFirstHour} onChange={(n) => set("pricing", { ...draft.pricing, studioFirstHour: n })} />
          <NumField label="הסטודיו הקלאסי בלי מחיר שילוב: כל שעה נוספת" suffix="₪" value={draft.pricing.studioExtraHour} onChange={(n) => set("pricing", { ...draft.pricing, studioExtraHour: n })} />
          <NumField label="מקסימום בסטודיו לייפסטייל" suffix="חצאי שעה" value={draft.pricing.maxHouseHalfHours} onChange={(n) => set("pricing", { ...draft.pricing, maxHouseHalfHours: n })} />
          <NumField label="מקסימום בסטודיו הקלאסי" suffix="חצאי שעה" value={draft.pricing.maxStudioHalfHours} onChange={(n) => set("pricing", { ...draft.pricing, maxStudioHalfHours: n })} />
        </div>
        <p className="text-xs text-muted-foreground">
          כשלקוחה בוחרת גם סטודיו לייפסטייל וגם את הסטודיו הקלאסי, כל הזמן מחושב לפי "שני הסטודיואים ביחד: לשעה" (חצי שעה = חצי מהמחיר). "סטודיו לייפסטייל: שעה שלמה" הוא מחיר חבילה לשעה אחת; מעבר לשעה, כל חצי שעה נוספת לפי "כל חצי שעה נוספת". אם מוחקים מחיר שילוב (0) מחשבים את שני הסטודיואים בנפרד, לפי מחירי הסטודיו הקלאסי שמתחתיו. אם משנים מחיר כאן, כדאי לעדכן גם את השאלות הנפוצות והטקסט של השילוב שמזכירים סכום.
        </p>
        <div className="rounded-2xl border bg-muted/30 p-3">
          <p className="mb-2 text-sm font-medium">בדיקת מחיר (לפי הערכים שבטופס, גם לפני שמירה)</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="זמן בסטודיו לייפסטייל">
              <select value={qHouse} onChange={(e) => setQHouse(Number(e.target.value))} className="h-10 rounded-md border bg-background px-2 text-base">
                {Array.from({ length: (draft.pricing.maxHouseHalfHours || 0) + 1 }, (_, n) => (
                  <option key={n} value={n}>{n === 0 ? "ללא" : halfHoursLabel(n)}</option>
                ))}
              </select>
            </Field>
            <Field label="זמן בסטודיו הקלאסי">
              <select value={qStudio} onChange={(e) => setQStudio(Number(e.target.value))} className="h-10 rounded-md border bg-background px-2 text-base">
                {Array.from({ length: (draft.pricing.maxStudioHalfHours || 0) + 1 }, (_, n) => (
                  <option key={n} value={n}>{n === 0 ? "ללא" : halfHoursLabel(n)}</option>
                ))}
              </select>
            </Field>
            {quote && (
              <div className="min-w-[200px] flex-1 text-sm">
                {quote.lines.length === 0 ? <span className="text-muted-foreground">בחרו זמן כדי לראות מחיר</span> : quote.lines.map((l) => (
                  <div key={l.label} className="flex justify-between gap-6"><span>{l.label}</span><span>{l.amount} ₪</span></div>
                ))}
                {quote.lines.length > 0 && <div className="mt-1 flex justify-between gap-6 border-t pt-1 font-semibold"><span>סה״כ</span><span>{quote.total} ₪</span></div>}
              </div>
            )}
          </div>
        </div>
        <Field label="הערה מתחת למחיר">
          <Input value={draft.pricingNote} onChange={(e) => set("pricingNote", e.target.value)} maxLength={400} className={inputCls} />
        </Field>
        <Field label="הערה על שילוב עם הסטודיו">
          <Textarea value={draft.comboNote} onChange={(e) => set("comboNote", e.target.value)} maxLength={600} rows={2} className="text-base" />
        </Field>
      </SectionCard>

      <SectionCard section="video" description="הסרטון שמוצג בעמוד סטודיו לייפסטייל ומיד אחרי סרטון הסטודיו באתר. כתובת באתר (מתחילה ב-/) או https." dirty={dirtyOf("video")} busy={busy} onSave={() => saveSection("video")} onReset={() => resetSection("video")}>
        <Field label="כותרת מעל הסרטון">
          <Input value={draft.videoTitle} onChange={(e) => set("videoTitle", e.target.value)} maxLength={120} className={inputCls} />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="כתובת הסרטון" hint="ריק = לא מוצג סרטון בעמוד">
            <Input value={draft.videoUrl} onChange={(e) => set("videoUrl", e.target.value)} dir="ltr" className={inputCls} />
          </Field>
          <Field label="תמונת תצוגה לסרטון">
            <Input value={draft.videoPoster} onChange={(e) => set("videoPoster", e.target.value)} dir="ltr" className={inputCls} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => { set("videoUrl", "/lifestyle/video/lifestyle-home.mp4"); set("videoPoster", "/lifestyle/video/poster.jpg"); }}>
            שימוש בסרטון שמצורף לאתר
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => { set("videoUrl", ""); set("videoPoster", ""); }}>
            בלי סרטון
          </Button>
        </div>
        <VideoPreview url={clean.videoUrl} poster={clean.videoPoster} />
      </SectionCard>

      <SectionCard section="faq" description="שאלות ותשובות בתחתית העמוד." dirty={dirtyOf("faq")} busy={busy} onSave={() => saveSection("faq")} onReset={() => resetSection("faq")}>
        <ul className="space-y-3">
          {draft.faq.map((f, i) => (
            <li key={i} className="rounded-2xl border bg-background p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">שאלה {i + 1}</span>
                <div className="flex">
                  <button type="button" onClick={() => moveFaq(i, -1)} disabled={i === 0} aria-label="הזזה למעלה" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-30"><ChevronUp className="h-4 w-4" /></button>
                  <button type="button" onClick={() => moveFaq(i, 1)} disabled={i === draft.faq.length - 1} aria-label="הזזה למטה" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted disabled:opacity-30"><ChevronDown className="h-4 w-4" /></button>
                  <button type="button" onClick={() => set("faq", draft.faq.filter((_, j) => j !== i))} aria-label="מחיקה" className="grid h-9 w-9 place-items-center rounded-lg text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <Input value={f.q} onChange={(e) => set("faq", draft.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} placeholder="השאלה" maxLength={200} className={`${inputCls} mb-2`} />
              <Textarea value={f.a} onChange={(e) => set("faq", draft.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} placeholder="התשובה" maxLength={1200} rows={2} className="text-base" />
            </li>
          ))}
        </ul>
        {draft.faq.length < 12 && (
          <Button type="button" variant="outline" size="sm" onClick={() => set("faq", [...draft.faq, { q: "", a: "" }])} className="gap-1.5">
            <Plus className="h-4 w-4" /> הוספת שאלה
          </Button>
        )}
        <p className="text-xs text-muted-foreground">שאלה שחסר בה טקסט (שאלה או תשובה) לא נשמרת.</p>
      </SectionCard>

      <SectionCard section="gallery" description="תמונות נוספות מהסטודיו, בפס שבעמוד (בלי קשר לפינות)." dirty={dirtyOf("gallery")} busy={busy} onSave={() => saveSection("gallery")} onReset={() => resetSection("gallery")}>
        <PhotoListEditor photos={draft.gallery} onChange={(p) => set("gallery", p)} max={40} />
      </SectionCard>
    </div>
  );
}

function VideoPreview({ url, poster }: { url: string; poster: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url) return <p className="text-sm text-muted-foreground">אין סרטון מוגדר, הסרטון לא יוצג בעמוד.</p>;
  if (failed)
    return <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">הקובץ הזה לא נמצא באתר (עדיין לא הועלה או שהכתובת שגויה). בעמוד הסרטון פשוט לא יוצג עד שהקובץ יהיה במקומו.</p>;
  return <video key={url} src={url} poster={poster || undefined} controls preload="metadata" playsInline onError={() => setFailed(true)} className="max-h-56 w-full max-w-sm rounded-xl border bg-black" />;
}
