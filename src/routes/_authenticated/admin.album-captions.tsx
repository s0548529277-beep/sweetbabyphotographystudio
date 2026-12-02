// Album captions library (/admin/album-captions): type a title + a line under it, pick an original style,
// download a transparent PNG to place in a printed album. Runs only in the browser; nothing is saved
// on the server (the last texts are kept in this browser for convenience).
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Download, Type, RotateCcw, Shuffle, MonitorSmartphone, ImagePlus, X, FileUp, Lightbulb } from "lucide-react";
import { CAPTION_PHRASES } from "@/lib/caption-phrases";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPageHeader, AdminCard, AdminChips } from "@/components/admin/AdminUI";
import { requireAdminOption } from "@/lib/require-admin-option";
import {
  captionHebrewDate,
  addFontFiles,
  restoreSavedFontFiles,
  CAPTION_CATEGORIES,
  CAPTION_FONTS_URL,
  CAPTION_FONT_FACES,
  CAPTION_STYLES,
  BUILTIN_FONTS,
  buildComboStyles,
  detectFont,
  scanComputerFonts,
  captionFileName,
  renderCaption,
  type CaptionParams,
  type CaptionStyle,
  type FontEntry,
} from "@/lib/album-captions";

export const Route = createFileRoute("/_authenticated/admin/album-captions")({
  beforeLoad: () => requireAdminOption("admin_album_captions"),
  component: AlbumCaptionsPage,
});

const STORE_KEY = "sb_album_captions_text";
const FONTS_KEY = "sb_album_captions_fonts";

function loadStoredFonts(): FontEntry[] {
  try {
    const raw = localStorage.getItem(FONTS_KEY);
    const v = raw ? JSON.parse(raw) : null;
    if (Array.isArray(v)) return v.filter((f) => f && typeof f.family === "string");
  } catch {
    // storage blocked: no saved fonts
  }
  return [];
}
type Bg = "checker" | "white" | "cream" | "dark";
const BG_CLASS: Record<Bg, string> = {
  checker: "",
  white: "bg-white",
  cream: "bg-[#f3ebdd]",
  dark: "bg-[#2b2724]",
};
const CHECKER = {
  backgroundImage:
    "linear-gradient(45deg,#e8e4df 25%,transparent 25%),linear-gradient(-45deg,#e8e4df 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e8e4df 75%),linear-gradient(-45deg,transparent 75%,#e8e4df 75%)",
  backgroundSize: "20px 20px",
  backgroundPosition: "0 0,0 10px,10px -10px,-10px 0",
  backgroundColor: "#f7f5f2",
};

function useCaptionFonts() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!document.querySelector(`link[data-caption-fonts]`)) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = CAPTION_FONTS_URL;
      l.dataset.captionFonts = "1";
      document.head.appendChild(l);
    }
    let alive = true;
    // Load the Hebrew subset of every face before drawing (canvas does not wait for web fonts by itself).
    Promise.allSettled(CAPTION_FONT_FACES.map((f) => document.fonts.load(f, "אבגדה abc 123"))).then(() => {
      if (alive) setReady(true);
    });
    const t = setTimeout(() => alive && setReady(true), 6000);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, []);
  return ready;
}

function loadStoredText(): { title: string; sub: string; en?: string; birth?: { time: string; weight: string; place: string; date?: string; nameEn?: string }; poem?: string } {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (typeof v?.title === "string" && typeof v?.sub === "string") return v;
    }
  } catch {
    // browser storage can be blocked; fall back to the sample text
  }
  return { title: "הצילום הראשון", sub: "כסלו תשפ״ז" };
}

function downloadCanvas(canvas: HTMLCanvasElement, name: string) {
  canvas.toBlob((blob) => {
    if (!blob) {
      toast.error("לא הצלחנו ליצור את הקובץ");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, "image/png");
}

function AlbumCaptionsPage() {
  const fontsReady = useCaptionFonts();
  const [title, setTitle] = useState("הצילום הראשון");
  const [sub, setSub] = useState("כסלו תשפ״ז");
  const [en, setEn] = useState("Welcome Baby");
  const [birth, setBirth] = useState({ time: "07:45", weight: "3.220", place: "תל השומר", date: "", nameEn: "" });
  const [sizes, setSizes] = useState({ title: 1, sub: 1 });
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [fileFonts, setFileFonts] = useState<FontEntry[]>([]);
  const [heHand, setHeHand] = useState("");
  const [titleFont, setTitleFont] = useState("");
  const [subFont, setSubFont] = useState("");
  const [phraseCat, setPhraseCat] = useState(CAPTION_PHRASES[0].id);
  const [fontsTick, setFontsTick] = useState(0);
  const [letterCase, setLetterCase] = useState<"as" | "upper" | "lower">("as");
  const [poem, setPoem] = useState("ויום אחד הוא הגיע…\nהנסיך הקטן שלנו\nשחיכינו לו כל כך\nבא להגדיל את המשפחה\nולמלא את חיינו במתיקות");
  const [localFonts, setLocalFonts] = useState<FontEntry[]>([]);
  const [seed, setSeed] = useState(7);
  const [scanning, setScanning] = useState(false);
  const [manualFont, setManualFont] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [selectedId, setSelectedId] = useState(CAPTION_STYLES[0].id);
  const [colors, setColors] = useState<Record<string, { color: string; accent: string }>>({});
  const [bg, setBg] = useState<Bg>("checker");
  const [scale, setScale] = useState(1);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ url: string; w: number; h: number } | null>(null);

  useEffect(() => {
    const v = loadStoredText();
    setTitle(v.title);
    setSub(v.sub);
    if (typeof v.en === "string") setEn(v.en);
    if (v.birth && typeof v.birth.time === "string") setBirth({ date: "", nameEn: "", ...v.birth });
    if (typeof v.poem === "string") setPoem(v.poem);
    setLocalFonts(loadStoredFonts());
    try {
      setHeHand(localStorage.getItem("sb_album_captions_hehand") ?? "");
      setTitleFont(localStorage.getItem("sb_album_captions_titlefont") ?? "");
      setSubFont(localStorage.getItem("sb_album_captions_subfont") ?? "");
    } catch {
      // ignore
    }
    // font files loaded earlier from the computer (kept in this browser)
    restoreSavedFontFiles().then((list) => {
      if (list.length) {
        setFileFonts(list);
        setFontsTick((n) => n + 1);
      }
    });
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("sb_album_captions_hehand", heHand);
      localStorage.setItem("sb_album_captions_titlefont", titleFont);
      localStorage.setItem("sb_album_captions_subfont", subFont);
    } catch {
      // ignore
    }
  }, [heHand, titleFont, subFont]);
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ title, sub, en, birth, poem }));
    } catch {
      // ignore
    }
  }, [title, sub, en, birth, poem]);

  const allFonts = useMemo(() => {
    const seen = new Set<string>();
    return [...fileFonts, ...localFonts].filter((f) => {
      const k = f.family.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [fileFonts, localFonts]);
  const fontOptions = useMemo(() => {
    const seen = new Set<string>();
    return [...allFonts, ...BUILTIN_FONTS].filter((f) => {
      const k = f.family.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [allFonts]);
  const heHandOptions = useMemo(() => allFonts.filter((f) => f.he).sort((a, b) => Number(b.script) - Number(a.script)), [allFonts]);
  const combos = useMemo(() => buildComboStyles([...BUILTIN_FONTS, ...allFonts], seed), [allFonts, seed]);
  const allStyles = useMemo(() => [...combos, ...CAPTION_STYLES], [combos]);
  const style = allStyles.find((s) => s.id === selectedId) ?? CAPTION_STYLES[0];

  const saveFonts = (list: FontEntry[]) => {
    setLocalFonts(list);
    try {
      localStorage.setItem(FONTS_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  };
  const scan = async () => {
    setScanning(true);
    try {
      const r = await scanComputerFonts();
      saveFonts(r.fonts);
      setCat("combos");
      const heCount = r.fonts.filter((f) => f.he).length;
      toast.success(
        `נמצאו ${r.fonts.length} גופנים במחשב (${heCount} עם עברית)` + (r.method === "probe" ? " · הדפדפן לא מאפשר רשימה מלאה, נבדקו גופנים נפוצים" : ""),
      );
    } finally {
      setScanning(false);
    }
  };
  const addManualFont = () => {
    const name = manualFont.trim();
    if (!name) return;
    const d = detectFont(name);
    if (!d) {
      toast.error("הגופן לא נמצא במחשב הזה. צריך לכתוב את השם בדיוק כמו בתוכנות.");
      return;
    }
    saveFonts([...localFonts.filter((f) => f.family.toLowerCase() !== name.toLowerCase()), d]);
    setManualFont("");
    toast.success(`נוסף: ${name}${d.he ? " (עם עברית)" : ""}`);
  };
  const paramsFor = (s: CaptionStyle): CaptionParams => ({
    title: title.trim(),
    sub: sub.trim(),
    en: en.trim(),
    birthTime: birth.time,
    birthWeight: birth.weight,
    birthPlace: birth.place,
    birthDate: birth.date,
    birthNameEn: birth.nameEn,
    poem,
    titleScale: sizes.title,
    subScale: sizes.sub,
    letterCase,
    photo,
    heHandFont: heHand,
    titleFont,
    subFont,
    color: colors[s.id]?.color ?? s.color,
    accent: colors[s.id]?.accent ?? s.accent,
  });

  const visible = useMemo(() => (cat === "all" ? allStyles : allStyles.filter((s) => s.cat === cat)), [cat, allStyles]);

  // Thumbnails (small render), debounced while typing.
  useEffect(() => {
    if (!fontsReady) return;
    const t = setTimeout(() => {
      const next: Record<string, string> = {};
      for (const s of visible) {
        try {
          next[s.id] = renderCaption(s, paramsFor(s), 0.22).toDataURL("image/png");
        } catch {
          // a broken style must not break the page
        }
      }
      setThumbs((prev) => ({ ...prev, ...next }));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontsReady, visible, title, sub, en, birth, poem, sizes, letterCase, photo, heHand, titleFont, subFont, fontsTick, colors]);

  // Large preview of the chosen style.
  useEffect(() => {
    if (!fontsReady) return;
    const t = setTimeout(() => {
      const cv = renderCaption(style, paramsFor(style), 0.5);
      setPreview({ url: cv.toDataURL("image/png"), w: cv.width * 2, h: cv.height * 2 });
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontsReady, selectedId, allStyles, title, sub, en, birth, poem, sizes, letterCase, photo, heHand, titleFont, subFont, fontsTick, colors]);

  const download = () => {
    if (!title.trim()) {
      toast.error("כתבי כיתוב קודם");
      return;
    }
    const cv = renderCaption(style, paramsFor(style), scale);
    downloadCanvas(cv, captionFileName(style, paramsFor(style)));
    toast.success(`הורד PNG שקוף · ${cv.width}×${cv.height}`);
  };

  const setColor = (key: "color" | "accent", v: string) =>
    setColors((prev) => ({ ...prev, [style.id]: { color: prev[style.id]?.color ?? style.color, accent: prev[style.id]?.accent ?? style.accent, [key]: v } }));

  const chipItems = [
    { key: "all", label: "הכל", count: allStyles.length },
    ...CAPTION_CATEGORIES.map((c) => ({ key: c.id, label: c.label, count: allStyles.filter((s) => s.cat === c.id).length })),
  ];

  const bgStyle = bg === "checker" ? CHECKER : undefined;

  return (
    <div dir="rtl">
      <AdminPageHeader
        icon={Type}
        eyebrow="תמונות וגלריות"
        title="כיתובים לאלבום"
        description="כותבים כותרת ושורה מתחתיה, בוחרים עיצוב ומורידים PNG שקוף להנחה על עמוד באלבום."
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <AdminCard title={`התצוגה · ${style.name}`} className="lg:sticky lg:top-2 lg:z-20 lg:shadow-md">
            <div className={`grid min-h-[180px] place-items-center overflow-hidden rounded-2xl border border-primary/10 p-4 ${BG_CLASS[bg]}`} style={bgStyle}>
              {!fontsReady ? (
                <p className="text-sm text-muted-foreground">טוענת גופנים…</p>
              ) : preview ? (
                <img src={preview.url} alt={title} className="max-h-[240px] w-auto max-w-full" />
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>רקע לתצוגה בלבד:</span>
              {(["checker", "white", "cream", "dark"] as Bg[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBg(b)}
                  className={`rounded-full border px-3 py-1 ${bg === b ? "border-primary bg-primary text-primary-foreground" : "border-primary/10 bg-card"}`}
                >
                  {b === "checker" ? "שקוף" : b === "white" ? "לבן" : b === "cream" ? "קרם" : "כהה"}
                </button>
              ))}
            </div>

            {/* Everything the owner changes often, right under the live caption */}
            <div className="mt-3 grid gap-3 border-t border-primary/10 pt-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">צבעים</span>
                {style.fixedColors ? (
                  <p className="text-xs text-muted-foreground">בעיצוב הזה הצבעים קבועים (זהב).</p>
                ) : (
                  <div className="flex items-center gap-2">
                    <input type="color" title="צבע ראשי" aria-label="צבע ראשי" className="h-9 w-11 cursor-pointer rounded border border-primary/10" value={paramsFor(style).color} onChange={(e) => setColor("color", e.target.value)} />
                    <input type="color" title="צבע משני" aria-label="צבע משני" className="h-9 w-11 cursor-pointer rounded border border-primary/10" value={paramsFor(style).accent} onChange={(e) => setColor("accent", e.target.value)} />
                    {colors[style.id] && (
                      <button
                        type="button"
                        title="צבעי ברירת מחדל"
                        aria-label="צבעי ברירת מחדל"
                        className="rounded-full border border-primary/10 p-2 hover:bg-muted"
                        onClick={() =>
                          setColors((prev) => {
                            const n = { ...prev };
                            delete n[style.id];
                            return n;
                          })
                        }
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
              <label className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">גופן הכותרת</span>
                <select className="w-full rounded-md border border-primary/10 bg-background px-2 py-2 text-base" value={titleFont} onChange={(e) => setTitleFont(e.target.value)}>
                  <option value="">כמו בעיצוב</option>
                  {fontOptions.map((f) => (
                    <option key={f.family} value={f.family} style={{ fontFamily: `'${f.family}'` }}>
                      {f.family}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">גופן השורה השנייה</span>
                <select className="w-full rounded-md border border-primary/10 bg-background px-2 py-2 text-base" value={subFont} onChange={(e) => setSubFont(e.target.value)}>
                  <option value="">כמו בעיצוב</option>
                  {fontOptions.map((f) => (
                    <option key={f.family} value={f.family} style={{ fontFamily: `'${f.family}'` }}>
                      {f.family}
                    </option>
                  ))}
                </select>
              </label>
              <div className="text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">
                  הורדה{preview ? ` · ${Math.round(preview.w * scale)}×${Math.round(preview.h * scale)}` : ""}
                </span>
                <div className="flex gap-2">
                  <select className="rounded-md border border-primary/10 bg-background px-2 py-2 text-base" value={scale} onChange={(e) => setScale(Number(e.target.value))} aria-label="גודל">
                    <option value={0.75}>בינוני</option>
                    <option value={1}>גדול</option>
                    <option value={1.5}>גדול מאוד</option>
                  </select>
                  <Button className="flex-1" onClick={download} disabled={!fontsReady}>
                    <Download className="ml-1 h-4 w-4" /> PNG
                  </Button>
                </div>
              </div>
            </div>
            {(titleFont || subFont) && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                הגופן שנבחר מחליף את גופן העיצוב בכל הסגנונות.{" "}
                <button type="button" className="underline" onClick={() => { setTitleFont(""); setSubFont(""); }}>
                  חזרה לגופני העיצוב
                </button>
              </p>
            )}
          </AdminCard>

          <AdminCard title="ספריית העיצובים">
            <AdminChips items={chipItems} value={cat} onChange={setCat} wrap />
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {visible.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`group overflow-hidden rounded-2xl border text-right transition ${
                    s.id === selectedId ? "border-primary ring-2 ring-primary/30" : "border-primary/10 hover:border-primary/40"
                  }`}
                >
                  <div className={`grid h-28 place-items-center p-2 ${BG_CLASS[bg]}`} style={bgStyle}>
                    {thumbs[s.id] ? <img src={thumbs[s.id]} alt="" className="max-h-full max-w-full" /> : <span className="text-xs text-muted-foreground">…</span>}
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                    <span className="truncate text-sm">{s.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{CAPTION_CATEGORIES.find((c) => c.id === s.cat)?.label}</span>
                  </div>
                </button>
              ))}
            </div>
          </AdminCard>
        </div>

        <div className="space-y-5 lg:sticky lg:top-2 lg:max-h-[calc(100vh-1rem)] lg:self-start lg:overflow-y-auto lg:pl-1">
          <AdminCard title="הטקסט">
            <label className="block text-sm">
              כותרת
              <Input className="mt-1 text-base" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="mt-3 block text-sm">
              שורה מתחת (לא חובה)
              <Input className="mt-1 text-base" value={sub} maxLength={80} onChange={(e) => setSub(e.target.value)} />
            </label>
            <label className="mt-3 block text-sm">
              שורה באנגלית (לשילובים)
              <Input className="mt-1 text-base" dir="ltr" value={en} maxLength={60} onChange={(e) => setEn(e.target.value)} />
            </label>
            <label className="mt-3 block text-sm">
              שיר / ברכה ארוכה (לעיצובי השיר, שורה בכל שורה)
              <textarea
                className="mt-1 w-full rounded-md border border-primary/10 bg-background px-3 py-2 text-base"
                rows={5}
                maxLength={600}
                value={poem}
                onChange={(e) => setPoem(e.target.value)}
              />
            </label>
            <div className="mt-3 rounded-2xl border border-primary/10 p-3">
              <p className="text-sm font-medium">פרטי לידה (לעיצובי "פרטי לידה")</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <label className="text-xs">
                  שעה
                  <Input className="mt-1 text-base" dir="ltr" value={birth.time} maxLength={12} onChange={(e) => setBirth((b) => ({ ...b, time: e.target.value }))} />
                </label>
                <label className="text-xs">
                  משקל
                  <Input className="mt-1 text-base" dir="ltr" value={birth.weight} maxLength={12} onChange={(e) => setBirth((b) => ({ ...b, weight: e.target.value }))} />
                </label>
                <label className="text-xs">
                  מקום
                  <Input className="mt-1 text-base" value={birth.place} maxLength={30} onChange={(e) => setBirth((b) => ({ ...b, place: e.target.value }))} />
                </label>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-xs">
                  שם באנגלית
                  <Input className="mt-1 text-base" dir="ltr" placeholder="Meir" value={birth.nameEn} maxLength={40} onChange={(e) => setBirth((b) => ({ ...b, nameEn: e.target.value }))} />
                </label>
                <label className="text-xs">
                  תאריך לידה
                  <Input className="mt-1 text-base" type="date" value={birth.date} onChange={(e) => setBirth((b) => ({ ...b, date: e.target.value }))} />
                </label>
              </div>
              {birth.date && <p className="mt-1 text-xs text-primary">התאריך העברי: {captionHebrewDate(birth.date) || "—"}</p>}
              <p className="mt-1 text-[11px] text-muted-foreground">
                בפרטי לידה: הכותרת = השם בעברית. כשבוחרים תאריך לידה מופיעים התאריך העברי והלועזי (במקום השורה מתחת). שדה ריק לא מוצג.
              </p>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">בעיצובי "תאריכים" השורה השנייה היא התאריך הגדול. השורה באנגלית מופיעה רק בשילובי עברית ואנגלית.</p>
          </AdminCard>

          {style.photoSlot && (
            <AdminCard title="תמונה בחלון">
              <p className="text-sm text-muted-foreground">התמונה ממלאת את החלון ונכנסת לקובץ שמורידים. היא נשארת רק במחשב הזה ולא עולה לאתר. בלי תמונה החלון שקוף.</p>
              <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-primary/20 px-3 py-2 text-sm hover:bg-cream">
                <ImagePlus className="h-4 w-4" /> {photo ? "החלפת תמונה" : "הוספת תמונה"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    const url = URL.createObjectURL(f);
                    const img = new Image();
                    img.onload = () => setPhoto(img);
                    img.onerror = () => toast.error("לא הצלחנו לפתוח את התמונה");
                    img.src = url;
                  }}
                />
              </label>
              {photo && (
                <Button className="mt-2 w-full" variant="ghost" size="sm" onClick={() => setPhoto(null)}>
                  <X className="ml-1 h-4 w-4" /> הסרת התמונה (חלון שקוף)
                </Button>
              )}
            </AdminCard>
          )}

          <AdminCard title="גודל ואותיות">
            {(
              [
                ["title", "גודל הכותרת"],
                ["sub", "גודל שאר הטקסט"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="mb-3 block text-sm">
                {label}: {Math.round(sizes[k] * 100)}%
                <input
                  type="range"
                  min={50}
                  max={160}
                  step={5}
                  value={Math.round(sizes[k] * 100)}
                  onChange={(e) => setSizes((v) => ({ ...v, [k]: Number(e.target.value) / 100 }))}
                  className="mt-1 w-full accent-[hsl(var(--primary))]"
                />
              </label>
            ))}
            <p className="text-sm">אותיות באנגלית</p>
            <div className="mt-1 flex flex-wrap gap-2 text-sm">
              {(
                [
                  ["as", "כמו שכתבתי"],
                  ["upper", "ABC גדולות"],
                  ["lower", "abc קטנות"],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLetterCase(k)}
                  className={`rounded-full border px-3 py-1 ${letterCase === k ? "border-primary bg-primary text-primary-foreground" : "border-primary/10 bg-card"}`}
                >
                  {l}
                </button>
              ))}
            </div>
            {(sizes.title !== 1 || sizes.sub !== 1 || letterCase !== "as") && (
              <Button className="mt-3" variant="ghost" size="sm" onClick={() => { setSizes({ title: 1, sub: 1 }); setLetterCase("as"); }}>
                <RotateCcw className="ml-1 h-4 w-4" /> חזרה לגודל המקורי
              </Button>
            )}
          </AdminCard>

          <AdminCard title="רעיונות לכיתובים">
            <p className="text-sm text-muted-foreground">
              <Lightbulb className="ml-1 inline h-4 w-4" />
              לחיצה על רעיון ממלאת את הכותרת בעברית ואת השורה באנגלית.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CAPTION_PHRASES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setPhraseCat(g.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${phraseCat === g.id ? "border-primary bg-primary text-primary-foreground" : "border-primary/10 bg-card"}`}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {CAPTION_PHRASES.find((g) => g.id === phraseCat)?.items.map((it) => (
                <button
                  key={it.he}
                  type="button"
                  onClick={() => {
                    setTitle(it.he);
                    setEn(it.en);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-primary/10 px-3 py-1.5 text-right text-sm hover:bg-cream"
                >
                  <span>{it.he}</span>
                  <span dir="ltr" className="text-xs text-muted-foreground">
                    {it.en}
                  </span>
                </button>
              ))}
            </div>
          </AdminCard>

          <AdminCard title="הגופנים במחשב שלי">
            <p className="text-sm text-muted-foreground">
              סורקים את הגופנים שמותקנים במחשב, והאתר בונה מהם שילובים של עברית ואנגלית. הגופנים לא עולים לשום מקום, הם רק משמשים לציור במחשב הזה.
            </p>
            <Button className="mt-3 w-full" variant="outline" onClick={scan} disabled={scanning || !fontsReady}>
              <MonitorSmartphone className="ml-2 h-4 w-4" /> {scanning ? "סורקת…" : localFonts.length ? "סריקה מחדש" : "סריקת הגופנים במחשב"}
            </Button>
            {localFonts.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {localFonts.length} גופנים מהמחשב · {localFonts.filter((f) => f.he).length} עם עברית · {localFonts.filter((f) => f.en && !f.he).length} באנגלית
              </p>
            )}
            <Button className="mt-2 w-full" variant="ghost" onClick={() => { setSeed((n) => n + 1); setCat("combos"); }}>
              <Shuffle className="ml-2 h-4 w-4" /> שילובים חדשים
            </Button>
            <div className="mt-2 flex gap-2">
              <Input className="text-base" dir="ltr" placeholder="שם גופן להוספה" value={manualFont} onChange={(e) => setManualFont(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addManualFont()} />
              <Button variant="outline" onClick={addManualFont}>הוספה</Button>
            </div>
            <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-primary/20 px-3 py-2 text-sm hover:bg-cream">
              <FileUp className="h-4 w-4" /> טעינת קובצי גופנים מהמחשב (TTF / OTF)
              <input
                type="file"
                multiple
                accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                className="hidden"
                onChange={async (e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  if (!files.length) return;
                  const r = await addFontFiles(files);
                  setFileFonts((prev) => {
                    const names = new Set(r.added.map((f) => f.family.toLowerCase()));
                    return [...prev.filter((f) => !names.has(f.family.toLowerCase())), ...r.added];
                  });
                  setFontsTick((n) => n + 1);
                  setCat("combos");
                  const heCount = r.added.filter((f) => f.he).length;
                  if (r.added.length) toast.success(`נטענו ${r.added.length} גופנים (${heCount} עם עברית). הם נשמרים רק בדפדפן הזה.`);
                  if (r.failed.length) toast.error(`לא נטענו: ${r.failed.slice(0, 4).join(", ")}`);
                }}
              />
            </label>
            {fileFonts.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{fileFonts.length} גופנים נטענו מקבצים</p>}
            <label className="mt-3 block text-sm">
              גופן כתב יד בעברית (רק בעיצובי כתב יד)
              <select
                className="mt-1 w-full rounded-md border border-primary/10 bg-background px-3 py-2 text-base"
                value={heHand}
                onChange={(e) => setHeHand(e.target.value)}
              >
                <option value="">ברירת מחדל (Amatic SC)</option>
                {heHandOptions.map((f) => (
                  <option key={f.family} value={f.family}>
                    {f.family}
                    {f.script ? " · כתב יד" : ""}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-[11px] text-muted-foreground">משמש בכל עיצוב שיש בו כתב יד בעברית (שיר, כתב יד חוצה, שם מעל מילה עבה ועוד).</p>
            <p className="mt-2 text-[11px] text-muted-foreground">בכרום ובאדג׳ הדפדפן יבקש אישור לראות את הגופנים. בדפדפנים אחרים נבדקים גופנים נפוצים, ואפשר להוסיף גופן לפי שם.</p>
          </AdminCard>

        </div>
      </div>
    </div>
  );
}
