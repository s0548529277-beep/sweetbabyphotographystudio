import { heError } from "@/lib/he-errors";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Images,
  Loader2,
  Trash2,
  Upload,
  ChevronLeft,
  ChevronRight,
  Eye,
  GripVertical,
  RotateCcw,
  ImageIcon,
  Ratio,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import {
  builtinEntries,
  EMAIL_HEART_PAGE,
  fetchPageImages,
  PAGE_IMAGE_KEYS,
  resetEmailHeart,
  resetSiteIcon,
  resolveAspect,
  rowUrl,
  saveAspect,
  saveEmailHeart,
  saveSiteIcon,
  SITE_ICON_PAGE,
  type PageImage,
} from "@/lib/page-images";
import heartIcon from "@/assets/heart-gradient.png";
import { AdminPageHeader, EmptyState } from "@/components/admin/AdminUI";

export const Route = createFileRoute("/_authenticated/admin/gallery")({
  component: AdminGalleryPage,
});

const TABS = [
  { key: PAGE_IMAGE_KEYS.studioRental, label: "השכרת סטודיו" },
  { key: PAGE_IMAGE_KEYS.photographyStudio, label: "צילומים – בסטודיו" },
  { key: PAGE_IMAGE_KEYS.photographyOutdoor, label: "צילומים – בטבע" },
  { key: PAGE_IMAGE_KEYS.homeHero, label: "דף הבית – תמונות מתחלפות" },
  { key: PAGE_IMAGE_KEYS.newborn, label: "ניו-בורן – דף נחיתה" },
  { key: PAGE_IMAGE_KEYS.birthBasket, label: "סל לידה – תמונות למייל האוטומטי" },
  { key: PAGE_IMAGE_KEYS.rentalInspiration, label: "השכרת אביזרים – תמונות מתחלפות" },
  { key: PAGE_IMAGE_KEYS.about, label: "עלינו – תמונות" },
  { key: PAGE_IMAGE_KEYS.portfolioNewborn, label: "פורטפוליו – ניו-בורן" },
  { key: PAGE_IMAGE_KEYS.portfolioCakeSmash, label: "פורטפוליו – גיל שנה" },
  { key: PAGE_IMAGE_KEYS.portfolioUpsherin, label: "פורטפוליו – חלאקה" },
  { key: PAGE_IMAGE_KEYS.portfolioFamily, label: "פורטפוליו – משפחה" },
  { key: PAGE_IMAGE_KEYS.portfolioStudioOutdoor, label: "פורטפוליו – סטודיו וחוץ" },
  { key: PAGE_IMAGE_KEYS.portfolioBatMitzvah, label: "פורטפוליו – בת מצווה" },
  { key: PAGE_IMAGE_KEYS.portfolioAlbums, label: "פורטפוליו – אלבומים" },
  { key: SITE_ICON_PAGE, label: "סמל האתר (הלב)" },
  { key: EMAIL_HEART_PAGE, label: "הלב במיילים" },
] as const;

/** Single "config row" image setting (chat bot avatar / site icon) —
 * upload replaces it, reset deletes the row so the bundled default takes
 * over again. Shared by both single-image tabs below to avoid duplicating
 * the same upload/reset plumbing per setting. */
function useSingleImageConfig(
  pageKey: string,
  save: (url: string, path: string) => Promise<void>,
  reset: () => Promise<void>,
) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["page-images", pageKey],
    queryFn: () => fetchPageImages(pageKey),
  });
  const url = (query.data ?? []).find((r) => r.source === "config")?.url || null;
  const refresh = () => qc.invalidateQueries({ queryKey: ["page-images", pageKey] });

  const handleFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const compressed = await compressImage(file);
      const { url: newUrl, path } = await uploadToStorage(compressed);
      await save(newUrl, path);
      refresh();
      toast.success("התמונה עודכנה");
    } catch (e) {
      toast.error(heError(e, "שגיאה בהעלאת התמונה"));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      await reset();
      refresh();
      toast.success("חזרה לברירת המחדל");
    } catch (e) {
      toast.error(heError(e, "שגיאה באיפוס"));
    } finally {
      setBusy(false);
    }
  };

  return { url, busy, inputRef, handleFile, handleReset };
}

function SingleImageConfigCard({
  hint,
  url,
  defaultUrl,
  busy,
  inputRef,
  onFile,
  onReset,
  square,
}: {
  hint: string;
  url: string | null;
  defaultUrl: string;
  busy: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onFile: (files: FileList | null) => void;
  onReset: () => void;
  square?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-6 rounded-3xl border border-primary/10 bg-card p-6 shadow-sm">
      <img
        src={url ?? defaultUrl}
        alt="התמונה הנוכחית"
        className={`h-24 w-24 shrink-0 object-cover border border-primary/10 bg-cream ${square ? "rounded-2xl" : "rounded-full"}`}
      />
      <div className="min-w-0 flex-1 basis-60 space-y-3">
        <p className="text-sm text-muted-foreground">{hint}</p>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onFile(e.target.files)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-5 h-10 text-sm disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            העלאת תמונה חדשה
          </button>
          {url && (
            <button
              type="button"
              disabled={busy}
              onClick={onReset}
              className="inline-flex items-center gap-2 rounded-full border border-primary/15 px-5 h-10 text-sm hover:bg-cream disabled:opacity-60"
            >
              <RotateCcw className="h-4 w-4" /> חזרה לברירת המחדל
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

async function uploadToStorage(file: File) {
  const ext = file.name.split(".").pop() ?? "jpg";
  const path = `pages/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("items").upload(path, file, { upsert: false });
  if (error) throw error;
  const { data, error: signErr } = await supabase.storage
    .from("items")
    .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
  if (signErr || !data?.signedUrl) throw signErr ?? new Error("שגיאה ביצירת קישור לתמונה");
  return { url: data.signedUrl, path };
}

function AdminGalleryPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState<string>(PAGE_IMAGE_KEYS.studioRental);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const images = useQuery({
    queryKey: ["page-images", page],
    queryFn: () => fetchPageImages(page),
  });

  const rows = (images.data ?? []).filter((r) => r.source !== "config");
  const aspect = resolveAspect(images.data);
  const refresh = () => qc.invalidateQueries({ queryKey: ["page-images", page] });

  // Site icon ("the heart") — same synthetic-page config pattern as the
  // hero variant used to be, per explicit request to make it replaceable
  // without a developer. The chat bot avatar used to work the same way but
  // is now fixed permanently (see ChatBot.tsx) — no admin control here.
  const siteIcon = useSingleImageConfig(SITE_ICON_PAGE, saveSiteIcon, resetSiteIcon);
  const emailHeart = useSingleImageConfig(EMAIL_HEART_PAGE, saveEmailHeart, resetEmailHeart);

  // Bundled site photos are adopted into the gallery automatically, so every
  // image on every page can be deleted / reordered from here.
  useEffect(() => {
    if (!images.data) return;
    const adopted = new Set(
      images.data.filter((r) => r.source === "builtin").map((r) => r.storage_path ?? ""),
    );
    const pending = builtinEntries(page).filter((e) => !adopted.has(e.key));
    if (pending.length === 0) return;
    let cancelled = false;
    (async () => {
      let sort = images.data!.length
        ? Math.min(...images.data!.map((r) => r.sort_order)) - pending.length
        : 0;
      const payload = pending.map((e) => ({
        page,
        url: e.url,
        storage_path: e.key,
        source: "builtin",
        caption: null,
        sort_order: sort++,
      }));
      const { error } = await supabase.from("page_images").insert(payload);
      if (!cancelled && !error) refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [images.data, page]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    setBusy(true);
    setProgress({ done: 0, total: list.length });
    let ok = 0;
    let sort = (rows.length ?? 0) + 1;
    // Newborn gets a higher-quality pass than the other galleries — per
    // explicit request that the photos on /newborn look sharper — since
    // it's a small, curated set rather than a large bulk gallery, the
    // extra storage per photo is a reasonable tradeoff.
    const isNewborn = page === PAGE_IMAGE_KEYS.newborn;
    for (const file of list) {
      try {
        const compressed = isNewborn
          ? await compressImage(file, 3200, 0.95)
          : await compressImage(file);
        const { url, path } = await uploadToStorage(compressed);
        const { error } = await supabase.from("page_images").insert({
          page,
          url,
          storage_path: path,
          caption: file.name.replace(/\.[^.]+$/, ""),
          sort_order: sort++,
        });
        if (error) throw error;
        ok++;
      } catch (e: any) {
        toast.error(`${file.name}: ${heError(e, "שגיאה בהעלאה")}`);
      }
      setProgress((p) => ({ ...p, done: p.done + 1 }));
    }
    setBusy(false);
    if (ok) toast.success(`הועלו ${ok} תמונות`);
    if (inputRef.current) inputRef.current.value = "";
    refresh();
  };

  const remove = async (img: PageImage) => {
    if (!confirm("למחוק את התמונה מהעמוד?")) return;
    if (img.source === "builtin") {
      // Bundled asset — keep the record so it isn't re-adopted, just hide it.
      const { error } = await supabase
        .from("page_images")
        .update({ hidden: true })
        .eq("id", img.id);
      if (error) return toast.error(heError(error.message));
    } else {
      const { error } = await supabase.from("page_images").delete().eq("id", img.id);
      if (error) return toast.error(heError(error.message));
      if (img.storage_path) await supabase.storage.from("items").remove([img.storage_path]);
    }
    toast.success("התמונה הוסרה מהעמוד");
    refresh();
  };

  const restore = async (img: PageImage) => {
    const { error } = await supabase.from("page_images").update({ hidden: false }).eq("id", img.id);
    if (error) return toast.error(heError(error.message));
    refresh();
  };

  /** Persist a full ordering (0..n-1) for the current page. */
  const persistOrder = async (ordered: PageImage[]) => {
    setBusy(true);
    for (let i = 0; i < ordered.length; i++) {
      if (ordered[i].sort_order === i) continue;
      const { error } = await supabase
        .from("page_images")
        .update({ sort_order: i })
        .eq("id", ordered[i].id);
      if (error) {
        setBusy(false);
        return toast.error(heError(error.message));
      }
    }
    setBusy(false);
    refresh();
  };

  /** Move the image at `from` to position `to` (drag & drop or number input). */
  const reorder = async (from: number, to: number) => {
    if (from === to || to < 0 || to >= rows.length) return;
    const next = [...rows];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    await persistOrder(next);
  };

  const move = (index: number, dir: -1 | 1) => reorder(index, index + dir);

  return (
    <div dir="rtl" className="space-y-6">
      <AdminPageHeader
        icon={Images}
        title="גלריות באתר"
        description="מוחקים, מסדרים ומעלים את התמונות של כל עמוד באתר — כולל אלה שהיו מוטמעות."
        actions={
          page !== SITE_ICON_PAGE && page !== EMAIL_HEART_PAGE ? (
            <>
              <input
                ref={inputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-5 h-11 text-sm disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {busy ? `מעלה ${progress.done}/${progress.total}...` : "העלאת תמונות"}
              </button>
            </>
          ) : undefined
        }
      />
      <p className="-mt-3 max-w-3xl rounded-2xl bg-cream/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        כל התמונות בעמודים – כולל אלה שהיו מוטמעות באתר – ניתנות למחיקה ולשינוי סדר מכאן: אפשר
        לגרור תמונה למקום חדש או להקליד מספר מיקום על התמונה. אפשר להעלות כמה תמונות בבת אחת.
      </p>

      <div className="rounded-3xl border border-primary/10 bg-card p-4 shadow-sm">
        <p className="mb-2.5 text-[11px] font-medium tracking-wide text-forest/80">בחירת עמוד לעריכה</p>
        <div className="flex flex-wrap gap-2" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={page === t.key}
              onClick={() => setPage(t.key)}
              className={`px-4 h-10 rounded-full text-sm transition-colors border ${
                page === t.key
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-card border-primary/10 hover:bg-cream"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {(page === PAGE_IMAGE_KEYS.homeHero || page === PAGE_IMAGE_KEYS.rentalInspiration) && (
        <div className="flex flex-wrap items-center gap-2 rounded-3xl border border-primary/10 bg-card p-4 shadow-sm">
          <Ratio className="h-4 w-4 text-forest" />
          <span className="text-sm text-muted-foreground">פורמט התמונות באתר:</span>
          {(
            [
              { key: "portrait", label: "לגובה (4:5)" },
              { key: "landscape", label: "לרוחב (16:9)" },
            ] as const
          ).map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={async () => {
                try {
                  await saveAspect(page, o.key);
                  refresh();
                  toast.success("הפורמט עודכן");
                } catch (e) {
                  toast.error(heError(e, "שגיאה בעדכון"));
                }
              }}
              className={`px-4 h-9 rounded-full text-sm border ${
                aspect === o.key
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-primary/15 hover:bg-cream"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      {page === SITE_ICON_PAGE && (
        <SingleImageConfigCard
          hint="הלב שמופיע בלשונית הדפדפן (favicon) ובפס הסטטיסטיקות בדף הבית. שינוי כאן חל תוך כמה שניות בדפדפנים שכבר פתוחים באתר — בלשונית סגורה שנפתחת מחדש זה מיידי."
          url={siteIcon.url}
          defaultUrl={heartIcon}
          busy={siteIcon.busy}
          inputRef={siteIcon.inputRef}
          onFile={siteIcon.handleFile}
          onReset={siteIcon.handleReset}
          square
        />
      )}

      {page === EMAIL_HEART_PAGE && (
        <SingleImageConfigCard
          hint="הלב שמופיע במיילים שנשלחים ללקוחות (חוזה, תזכורות, אישורי הזמנה וכו') במקום אימוג'י הלב. שינוי כאן חל על כל מייל חדש שנשלח מרגע העדכון."
          url={emailHeart.url}
          defaultUrl={heartIcon}
          busy={emailHeart.busy}
          inputRef={emailHeart.inputRef}
          onFile={emailHeart.handleFile}
          onReset={emailHeart.handleReset}
          square
        />
      )}

      {page !== SITE_ICON_PAGE &&
        page !== EMAIL_HEART_PAGE &&
        (images.isLoading ? (
          <div className="text-sm text-muted-foreground">טוען...</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={ImageIcon} title="אין עדיין תמונות בגלריה הזו." text='אין עדיין תמונות בגלריה הזו. לחצי על "העלאת תמונות".' />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {rows.map((img, i) => (
              <div
                key={img.id}
                draggable
                onDragStart={() => setDragIndex(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null) reorder(dragIndex, i);
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                className={`group relative aspect-square overflow-hidden rounded-3xl border bg-cream shadow-sm cursor-grab active:cursor-grabbing ${
                  dragIndex === i
                    ? "border-peach-deep ring-2 ring-peach-deep/40"
                    : "border-primary/10"
                } ${img.hidden ? "opacity-40" : ""}`}
              >
                <img
                  src={rowUrl(page, img)}
                  alt={img.caption ?? "תמונה"}
                  loading="lazy"
                  className="h-full w-full object-cover pointer-events-none"
                />
                <div className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-black/55 text-white text-[11px] px-2 py-0.5">
                  <GripVertical className="h-3 w-3 opacity-70" />
                  <input
                    type="number"
                    min={1}
                    max={rows.length}
                    defaultValue={i + 1}
                    key={`pos-${img.id}-${i}`}
                    disabled={busy}
                    onClick={(e) => e.stopPropagation()}
                    onDragStart={(e) => e.preventDefault()}
                    onBlur={(e) => {
                      const to = Number(e.target.value) - 1;
                      if (!Number.isNaN(to)) reorder(i, to);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    }}
                    className="w-9 bg-transparent text-center outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    aria-label="מיקום התמונה"
                  />
                  {img.hidden ? <span>· מוסתרת</span> : null}
                </div>

                {img.hidden ? (
                  <button
                    type="button"
                    onClick={() => restore(img)}
                    className="absolute top-2 left-2 h-9 w-9 rounded-full bg-black/60 text-white flex items-center justify-center"
                    aria-label="החזרת תמונה לעמוד"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => remove(img)}
                    className="absolute top-2 left-2 h-9 w-9 rounded-full bg-black/60 text-white flex items-center justify-center sm:opacity-0 sm:group-hover:opacity-100 transition"
                    aria-label="מחיקת תמונה"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <div className="absolute bottom-2 left-2 flex gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition">
                  <button
                    type="button"
                    disabled={busy || i === 0}
                    onClick={() => move(i, -1)}
                    className="h-9 w-9 rounded-full bg-black/60 text-white flex items-center justify-center disabled:opacity-30"
                    aria-label="הזזה אחורה"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busy || i === rows.length - 1}
                    onClick={() => move(i, 1)}
                    className="h-9 w-9 rounded-full bg-black/60 text-white flex items-center justify-center disabled:opacity-30"
                    aria-label="הזזה קדימה"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
