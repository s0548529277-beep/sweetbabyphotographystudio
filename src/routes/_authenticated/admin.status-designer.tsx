import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, Copy, Download, ImagePlus, Share2, Smartphone, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminPageHeader, AdminCard, AdminChips } from "@/components/admin/AdminUI";
import { supabase } from "@/integrations/supabase/client";
import { useCatalogCategories } from "@/lib/catalog";
import { makeHebrewMatcher } from "@/lib/hebrew-search";
import { requireAdminOption } from "@/lib/require-admin-option";
import { drawStatus, loadStatusFonts, resolvePalette } from "@/lib/status-canvas";
import {
  DEFAULT_DESIGN,
  STATUS_FORMATS,
  STATUS_IDEAS,
  STATUS_PALETTES,
  STATUS_TEMPLATES,
  applyIdea,
  dateChip,
  freeSundayToThursday,
  israelTodayISO,
  maxChips,
  monthDays,
  statusCaption,
  templateInfo,
  toggleDate,
  type StatusDesign,
  type StatusFont,
  type StatusFormat,
  type StatusPaletteKey,
  type StatusPhotoCfg,
  type StatusTemplate,
} from "@/lib/status-designer";

export const Route = createFileRoute("/_authenticated/admin/status-designer")({
  beforeLoad: () => requireAdminOption("admin_status_designer"),
  component: StatusDesignerPage,
});

const input = "w-full rounded-md border border-primary/10 bg-background px-3 py-2 text-sm";
const pill = (on: boolean) =>
  `h-9 rounded-full border px-4 text-sm transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-primary/10 bg-card hover:bg-cream"}`;

function StatusDesignerPage() {
  const [d, setD] = useState<StatusDesign>(DEFAULT_DESIGN);
  const [monthOffset, setMonthOffset] = useState(0);
  const [booked, setBooked] = useState<string[]>([]);
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [photoQuery, setPhotoQuery] = useState("");
  const [fontsReady, setFontsReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const blobUrl = useRef<string | null>(null);

  const fmt = STATUS_FORMATS[d.format];
  const info = templateInfo(d.template);
  const today = useMemo(() => israelTodayISO(), []);

  const set = <K extends keyof StatusDesign>(k: K, v: StatusDesign[K]) => setD((x) => ({ ...x, [k]: v }));
  const setPhoto = (patch: Partial<StatusPhotoCfg>) => setD((x) => ({ ...x, photo: { ...x.photo, ...patch } }));

  // Fonts first, otherwise the first draw would use a fallback font.
  useEffect(() => {
    let off = false;
    loadStatusFonts().finally(() => !off && setFontsReady(true));
    return () => {
      off = true;
    };
  }, []);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function");
    return () => {
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    };
  }, []);

  // Dates that already hold a session are marked (never pre-selected). Read-only; if it fails the dates can still be chosen by hand.
  useEffect(() => {
    let off = false;
    (async () => {
      const found: string[] = [];
      const sources: [string, boolean][] = [
        ["newborn_package_orders", false],
        ["outdoor_package_orders", false],
        ["bookings", true],
      ];
      for (const [table, skipCancelled] of sources) {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped table access
          let q = (supabase as any).from(table).select("session_date").gte("session_date", today);
          if (skipCancelled) q = q.neq("status", "cancelled");
          const { data, error } = await q;
          if (!error) for (const r of (data ?? []) as { session_date: string | null }[]) if (r.session_date) found.push(String(r.session_date).slice(0, 10));
        } catch {
          /* optional */
        }
      }
      if (!off) setBooked([...new Set(found)]);
    })();
    return () => {
      off = true;
    };
  }, [today]);

  const days = useMemo(() => monthDays(today, monthOffset), [today, monthOffset]);
  const dayChips = useMemo(() => days.map(dateChip), [days]);
  const freeDefault = useMemo(() => freeSundayToThursday(days, booked), [days, booked]);
  // Pre-select the free Sunday-to-Thursday dates again whenever the month or the booked list changes.
  useEffect(() => {
    setD((v) => ({ ...v, dates: freeDefault }));
  }, [freeDefault]);

  // The chosen photo.
  useEffect(() => {
    const src = d.photo.src;
    let off = false;
    const img = new Image();
    if (!src.startsWith("blob:") && !src.startsWith("data:")) img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!off) setPhotoImg(img);
    };
    img.onerror = () => {
      if (off) return;
      setPhotoImg(null);
      toast.error("לא הצלחתי לטעון את התמונה שנבחרה");
    };
    img.src = src;
    return () => {
      off = true;
    };
  }, [d.photo.src]);

  // Draw on every change.
  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    if (c.width !== fmt.w) c.width = fmt.w;
    if (c.height !== fmt.h) c.height = fmt.h;
    drawStatus(ctx, d, resolvePalette(d.palette), photoImg ? { img: photoImg, w: photoImg.naturalWidth, h: photoImg.naturalHeight } : null);
  }, [d, photoImg, fontsReady, fmt.w, fmt.h]);

  // Photos to choose from: the rental props only (product photos), never client or lifestyle photos.
  const catalog = useCatalogCategories();
  const propPhotos = useMemo(
    () => catalog.flatMap((c) => c.items.filter((it) => !it.hasHand && it.img && it.name).map((it) => ({ sku: String(it.sku), name: it.name, img: it.img, cat: c.title }))),
    [catalog],
  );
  const shownPhotos = useMemo(() => {
    const q = photoQuery.trim();
    const match = makeHebrewMatcher(q);
    return propPhotos.filter((p) => !q || p.sku === q || match(`${p.name} ${p.cat}`)).slice(0, 48);
  }, [propPhotos, photoQuery]);

  const onFile = (file?: File) => {
    if (!file) return;
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    const url = URL.createObjectURL(file);
    blobUrl.current = url;
    setPhoto({ src: url, zoom: 1, x: 50, y: 50 });
  };

  const caption = useMemo(() => statusCaption(d), [d]);

  const toBlob = () =>
    new Promise<Blob>((resolve, reject) => {
      const c = canvasRef.current;
      if (!c) return reject(new Error("no canvas"));
      try {
        c.toBlob((b) => (b ? resolve(b) : reject(new Error("empty"))), "image/png");
      } catch (e) {
        reject(e);
      }
    });
  const fileName = `sweet-baby-${d.format}.png`;
  const exportError = "לא הצלחתי להכין את התמונה. אם בחרת תמונה מהרשימה, אפשר להעלות תמונה מהמכשיר במקום.";

  const download = async () => {
    setBusy(true);
    try {
      const blob = await toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success("התמונה ירדה למכשיר. אפשר להעלות אותה לסטטוס בוואטסאפ");
    } catch {
      toast.error(exportError);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    setBusy(true);
    try {
      const blob = await toBlob();
      const file = new File([blob], fileName, { type: "image/png" });
      if (!navigator.canShare({ files: [file] })) {
        toast.error("המכשיר הזה לא תומך בשיתוף קובץ. אפשר להוריד את התמונה.");
        return;
      }
      await navigator.share({ files: [file], text: caption });
    } catch (e) {
      if ((e as { name?: string } | null)?.name !== "AbortError") toast.error(exportError);
    } finally {
      setBusy(false);
    }
  };

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      toast.success("הכיתוב הועתק. אפשר להדביק אותו בוואטסאפ");
    } catch {
      toast.error("לא הצלחתי להעתיק");
    }
  };

  const tooMany = d.dates.length > maxChips(d.format);

  return (
    <div dir="rtl" className="space-y-6">
      <AdminPageHeader
        icon={Smartphone}
        eyebrow="תקשורת ושיווק"
        title="עיצוב סטטוסים לוואטסאפ"
        description="בוחרים עיצוב מוכן, כותבים טקסט ובוחרים תמונה, ומורידים תמונה בגודל סטטוס או פוסט מרובע. התאריכים הפנויים נכתבים בעברית."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <AdminCard title="רעיונות מוכנים" description="לחיצה ממלאת כותרת, שורה שנייה ועיצוב" icon={Sparkles}>
            <div className="flex flex-wrap gap-2">
              {STATUS_IDEAS.map((i) => (
                <button key={i.label} type="button" onClick={() => setD((x) => applyIdea(x, i))} className={pill(false)}>
                  {i.label}
                </button>
              ))}
            </div>
          </AdminCard>

          <AdminCard title="עיצוב וגודל">
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 text-sm text-muted-foreground">פריסה</div>
                <AdminChips<StatusTemplate> items={STATUS_TEMPLATES.map((t) => ({ key: t.key, label: t.label }))} value={d.template} onChange={(k) => set("template", k)} wrap />
                <p className="mt-1.5 text-xs text-muted-foreground">{info.hint}</p>
              </div>
              <div>
                <div className="mb-1.5 text-sm text-muted-foreground">גודל</div>
                <AdminChips<StatusFormat>
                  items={(Object.keys(STATUS_FORMATS) as StatusFormat[]).map((k) => ({ key: k, label: STATUS_FORMATS[k].label }))}
                  value={d.format}
                  onChange={(k) => set("format", k)}
                  wrap
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">צבעים</span>
                {(Object.keys(STATUS_PALETTES) as StatusPaletteKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => set("palette", k)}
                    className={`flex h-9 items-center gap-2 rounded-full border px-3 text-sm ${d.palette === k ? "border-primary bg-cream" : "border-primary/10 bg-card"}`}
                  >
                    <span className="h-5 w-5 rounded-full border border-primary/15" style={{ background: `var(${STATUS_PALETTES[k].tokens.bg})` }} />
                    {STATUS_PALETTES[k].label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">גופן הכותרת</span>
                {([["tlv", "תל אביב"], ["clean", "נקי"]] as [StatusFont, string][]).map(([k, label]) => (
                  <button key={k} type="button" onClick={() => set("font", k)} className={pill(d.font === k)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </AdminCard>

          <AdminCard title="הטקסט">
            <div className="space-y-3">
              <label className="block text-sm">
                כותרת
                <input className={input} value={d.title} onChange={(e) => set("title", e.target.value)} />
              </label>
              <label className="block text-sm">
                שורה שנייה
                <input className={input} value={d.subtitle} onChange={(e) => set("subtitle", e.target.value)} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  שורה תחתונה
                  <input className={input} value={d.footer} onChange={(e) => set("footer", e.target.value)} />
                </label>
                <label className="block text-sm">
                  תווית עליונה (ריק = בלי)
                  <input className={input} value={d.badge} onChange={(e) => set("badge", e.target.value)} />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <label className="flex items-center gap-2">
                  גודל כותרת
                  <input type="range" min={70} max={130} value={d.titleSize} onChange={(e) => set("titleSize", Number(e.target.value))} />
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={d.showLogo} onChange={(e) => set("showLogo", e.target.checked)} /> שם הסטודיו למעלה
                </label>
                {d.template === "dates" && d.format === "status" && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={d.showPhoto} onChange={(e) => set("showPhoto", e.target.checked)} /> תמונה למעלה
                  </label>
                )}
              </div>
            </div>
          </AdminCard>

          {info.usesDates && (
            <AdminCard title="תאריכים פנויים" description="התאריכים נכתבים באותיות עבריות, בלי שבת." icon={CalendarDays}>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <button type="button" onClick={() => setMonthOffset(0)} className={pill(monthOffset === 0)}>
                    עד סוף החודש
                  </button>
                  <button type="button" onClick={() => setMonthOffset(1)} className={pill(monthOffset === 1)}>
                    החודש הבא
                  </button>
                  <button type="button" onClick={() => set("dates", [])} className="text-xs underline">
                    ניקוי
                  </button>
                  <button type="button" onClick={() => set("dates", freeDefault)} className="text-xs underline">
                    רק פנויים, ימים א׳–ה׳
                  </button>
                </div>
                {dayChips.length === 0 ? (
                  <p className="text-sm text-muted-foreground">אין ימים נוספים החודש. אפשר לעבור לחודש הבא.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {dayChips.map((c) => {
                      const on = d.dates.includes(c.iso);
                      const isBooked = booked.includes(c.iso);
                      return (
                        <button
                          key={c.iso}
                          type="button"
                          onClick={() => set("dates", toggleDate(d.dates, c.iso))}
                          title={isBooked ? "יש כבר הזמנה בתאריך הזה" : undefined}
                          className={`rounded-xl border px-3 py-1.5 text-sm ${on ? "border-primary bg-primary text-primary-foreground" : "border-primary/10 bg-card hover:bg-cream"} ${isBooked ? "line-through opacity-60" : ""}`}
                        >
                          {c.weekday} {c.dayMonth}
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  תאריכים שיש בהם הזמנה באתר מסומנים בקו ולא נבחרים מעצמם. תאריכים שנסגרו בדרך אחרת צריך להוריד ידנית.
                  {tooMany ? ` בתמונה מוצגים עד ${maxChips(d.format)} תאריכים.` : ""}
                </p>
              </div>
            </AdminCard>
          )}

          {info.usesPhoto && (
            <AdminCard title="תמונה" description="אפשר לבחור אביזר מהרשימה, או להעלות תמונה מהמכשיר." icon={ImagePlus}>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-primary/20 px-4 hover:bg-cream">
                    <ImagePlus className="h-4 w-4" /> תמונה מהמכשיר
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                  </label>
                  <input className={`${input} max-w-xs`} value={photoQuery} onChange={(e) => setPhotoQuery(e.target.value)} placeholder="חיפוש אביזר: שם או מק״ט" />
                </div>
                <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto rounded-2xl border border-primary/10 bg-background p-2 sm:grid-cols-6">
                  {shownPhotos.map((p) => (
                    <button
                      key={p.sku}
                      type="button"
                      title={p.name}
                      onClick={() => setPhoto({ src: p.img, zoom: 1, x: 50, y: 50 })}
                      className={`aspect-square overflow-hidden rounded-lg border-2 ${d.photo.src === p.img ? "border-primary" : "border-transparent"}`}
                    >
                      <img src={p.img} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
                    </button>
                  ))}
                  {shownPhotos.length === 0 && <p className="col-span-full p-3 text-sm text-muted-foreground">לא נמצאו אביזרים</p>}
                </div>
                <div className="grid gap-2 text-sm sm:grid-cols-3">
                  <label className="flex items-center gap-2">
                    זום
                    <input type="range" min={1} max={2.5} step={0.05} value={d.photo.zoom} onChange={(e) => setPhoto({ zoom: Number(e.target.value) })} />
                  </label>
                  <label className="flex items-center gap-2">
                    ימין־שמאל
                    <input type="range" min={0} max={100} value={d.photo.x} onChange={(e) => setPhoto({ x: Number(e.target.value) })} />
                  </label>
                  <label className="flex items-center gap-2">
                    למעלה־למטה
                    <input type="range" min={0} max={100} value={d.photo.y} onChange={(e) => setPhoto({ y: Number(e.target.value) })} />
                  </label>
                </div>
              </div>
            </AdminCard>
          )}
        </div>

        <div className="space-y-3 lg:sticky lg:top-24 lg:self-start">
          <div className="mx-auto" style={{ maxWidth: d.format === "status" ? 340 : 420 }}>
            <canvas
              ref={canvasRef}
              width={fmt.w}
              height={fmt.h}
              className="block h-auto w-full rounded-2xl border border-primary/10 shadow-md"
              aria-label="תצוגה מקדימה של התמונה"
            />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={download} disabled={busy} className="rounded-full px-6">
              <Download className="ml-2 h-4 w-4" /> {busy ? "מכין…" : "הורדת התמונה"}
            </Button>
            {canShare && (
              <Button variant="outline" onClick={share} disabled={busy} className="rounded-full px-5">
                <Share2 className="ml-2 h-4 w-4" /> שיתוף
              </Button>
            )}
            <Button variant="outline" onClick={copyCaption} className="rounded-full px-5">
              <Copy className="ml-2 h-4 w-4" /> העתקת כיתוב
            </Button>
          </div>
          <p className="text-center text-xs text-muted-foreground">התמונה נוצרת במכשיר ולא נשמרת באתר.</p>
        </div>
      </div>
    </div>
  );
}
