// "ניהול כפתורים": the window where she shows / hides, renames, reorders, replaces the content of, adds and deletes the ready-made
// WhatsApp buttons. Changes are kept in a draft and stored only when she presses "שמירה" (an unsaved draft asks before closing).
// All rules (validation, order, merge with the defaults) are in src/lib/whatsapp-quick-buttons.ts; this file only draws them.
// Everything on this screen is Hebrew.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowRight, ChevronDown, ChevronUp, Loader2, Pencil, Plus, RotateCcw, Trash2, TriangleAlert, Upload, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { saveQuickButtons } from "@/lib/whatsapp-quick-buttons.functions";
import { uploadQuickMedia } from "@/lib/whatsapp-quick-buttons-client";
import {
  QUICK_BUTTON_DEFAULTS,
  QUICK_IMAGE_PRESETS,
  QUICK_TOPICS,
  QUICK_VALIDATE_OPTIONS,
  quickTopicLabel,
} from "@/lib/whatsapp-quick-buttons-defaults";
import {
  QUICK_GROUPS,
  QUICK_KINDS,
  QUICK_LIMITS,
  addButton,
  buttonsOfGroup,
  compactForSave,
  describeSend,
  differsFromDefault,
  emptyButton,
  isHttpsUrl,
  isImageHttpsUrl,
  kindLabel,
  mediaPreview,
  mergeWithDefaults,
  moveButton,
  removeButton,
  replaceButton,
  resetToDefault,
  validateButton,
  type QuickButton,
  type QuickButtonsState,
  type QuickGroup,
  type QuickKind,
} from "@/lib/whatsapp-quick-buttons";
import { WA_MICHAL as WA } from "@/lib/chat-look";
import { MediaThumb, QuickKindIcon, QuickThumb } from "@/components/WhatsAppQuickBits";

const SHEET_CLASS =
  "flex flex-col overflow-hidden inset-x-0 bottom-0 top-auto left-0 w-full max-w-none translate-x-0 translate-y-0 rounded-t-2xl rounded-b-none p-4 pb-[max(1rem,env(safe-area-inset-bottom))] h-[92dvh] max-h-[92dvh] " +
  "sm:left-[50%] sm:top-[50%] sm:bottom-auto sm:inset-x-auto sm:w-full sm:max-w-2xl sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-lg sm:p-6 sm:h-[85dvh] sm:max-h-[85dvh]";

const FIELD = "h-11 w-full rounded-lg border bg-white px-3 text-base outline-none focus:ring-2 focus:ring-[#7a5a44]/40";
const AREA = "w-full rounded-lg border bg-white px-3 py-2.5 text-base leading-relaxed outline-none focus:ring-2 focus:ring-[#7a5a44]/40";
const PRIMARY = "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white transition disabled:opacity-50";
const OUTLINE = "inline-flex h-11 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium transition hover:bg-black/5 disabled:opacity-50";

type View = { v: "list" } | { v: "kind" } | { v: "edit"; button: QuickButton; isNew: boolean };
type Confirm = { type: "delete"; id: string; label: string } | { type: "resetAll" } | { type: "close" } | null;

export function WhatsAppQuickButtonsManager({
  open,
  onOpenChange,
  state,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the server sent (null while it loads). */
  state: QuickButtonsState | null;
  onSaved: () => void;
}) {
  const save = useServerFn(saveQuickButtons);
  const [draft, setDraft] = useState<QuickButton[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [initialKey, setInitialKey] = useState("");
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>({ v: "list" });
  const [errors, setErrors] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // A fresh open starts from what the server has; closing forgets the draft.
  useEffect(() => {
    if (!open) {
      setReady(false);
      return;
    }
    if (state && !ready) {
      setDraft(state.buttons);
      setPreviews({ ...state.storagePreviews });
      setInitialKey(JSON.stringify(compactForSave(state.buttons, QUICK_BUTTON_DEFAULTS)));
      setView({ v: "list" });
      setErrors(null);
      setReady(true);
    }
  }, [open, state, ready]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [view.v]);

  const dirty = ready && JSON.stringify(compactForSave(draft, QUICK_BUTTON_DEFAULTS)) !== initialKey;
  const sources = { storagePreviews: previews, topicFirst: state?.topicFirst ?? {} };

  const requestClose = (v: boolean) => {
    if (v) return;
    if (saving) return;
    if (dirty) setConfirm({ type: "close" });
    else onOpenChange(false);
  };

  async function doSave() {
    setSaving(true);
    setErrors(null);
    try {
      const res = await save({ data: { buttons: compactForSave(draft, QUICK_BUTTON_DEFAULTS) } });
      if (!res.ok) {
        setErrors(res.errors);
        setView({ v: "list" });
        return;
      }
      toast.success("הכפתורים נשמרו");
      onSaved();
      onOpenChange(false);
    } catch (e: any) {
      const text = typeof e?.message === "string" && /[א-ת]/.test(e.message) ? e.message : "השמירה נכשלה, נסי שוב";
      setErrors([text]);
    } finally {
      setSaving(false);
    }
  }

  const setPreview = (path: string, url: string) => setPreviews((p) => ({ ...p, [path]: url }));

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent dir="rtl" className={SHEET_CLASS}>
          <DialogHeader className="pr-7 text-right sm:text-right">
            <DialogTitle className="text-lg leading-tight" style={{ color: WA.accentDark }}>
              {view.v === "edit" ? (view.isNew ? "כפתור חדש" : "עריכת כפתור") : view.v === "kind" ? "איזה כפתור להוסיף?" : "ניהול כפתורים"}
            </DialogTitle>
            <DialogDescription className="text-right">
              {view.v === "list" ? "מה מוצג בחלון הכפתורים, באיזה סדר ומה נשלח. השינויים נשמרים רק אחרי לחיצה על שמירה." : view.v === "kind" ? "בוחרות סוג, ואחר כך ממלאות את התוכן." : "ממלאות את הפרטים ולוחצות אישור."}
            </DialogDescription>
          </DialogHeader>

          <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-0.5">
            {!ready && (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> טוענת…
              </div>
            )}

            {ready && view.v === "list" && (
              <ListView
                draft={draft}
                sources={sources}
                errors={errors}
                onToggle={(id, on) => setDraft((d) => d.map((b) => (b.id === id ? { ...b, enabled: on } : b)))}
                onMove={(id, dir) => setDraft((d) => moveButton(d, id, dir))}
                onEdit={(b) => setView({ v: "edit", button: b, isNew: false })}
                onReset={(id) => setDraft((d) => resetToDefault(d, id, QUICK_BUTTON_DEFAULTS))}
                onDelete={(b) => setConfirm({ type: "delete", id: b.id, label: b.label })}
                onAdd={() => setView({ v: "kind" })}
                onResetAll={() => setConfirm({ type: "resetAll" })}
              />
            )}

            {ready && view.v === "kind" && (
              <ul className="grid gap-2">
                {QUICK_KINDS.map((k) => (
                  <li key={k.id}>
                    <button
                      type="button"
                      onClick={() => setView({ v: "edit", button: emptyButton(k.id, draft.map((b) => b.id)), isNew: true })}
                      className="flex min-h-[3.5rem] w-full items-center gap-3 rounded-xl border bg-white p-3 text-right transition hover:shadow-md"
                      style={{ borderColor: WA.line }}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg" style={{ background: WA.tint, color: WA.accent }}>
                        <QuickKindIcon kind={k.id} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold" style={{ color: WA.ink }}>{k.label}</span>
                        <span className="block text-xs break-words" style={{ color: WA.muted }}>{k.hint}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {ready && view.v === "edit" && (
              <ButtonEditor
                key={view.button.id}
                initial={view.button}
                isNew={view.isNew}
                previews={previews}
                setPreview={setPreview}
                topicCounts={state?.topicCounts ?? {}}
                onCancel={() => setView({ v: "list" })}
                onDone={(b) => {
                  setDraft((d) => (view.isNew ? addButton(d, b) : replaceButton(d, b)));
                  setView({ v: "list" });
                }}
              />
            )}
          </div>

          {ready && view.v === "list" && (
            <div className="flex gap-2 border-t pt-3" style={{ borderColor: WA.line }}>
              <button type="button" onClick={doSave} disabled={saving || !dirty} className={`${PRIMARY} flex-1`} style={{ background: WA.accentDark }}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} שמירה
              </button>
              <button type="button" onClick={() => requestClose(false)} disabled={saving} className={`${OUTLINE} w-28`} style={{ borderColor: WA.line, color: WA.accentDark }}>
                {dirty ? "ביטול" : "סגירה"}
              </button>
            </div>
          )}
          {ready && view.v === "kind" && (
            <div className="border-t pt-3" style={{ borderColor: WA.line }}>
              <button type="button" onClick={() => setView({ v: "list" })} className={OUTLINE} style={{ borderColor: WA.line, color: WA.accentDark }}>
                <ArrowRight className="h-4 w-4" aria-hidden /> חזרה
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirm !== null} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle>
              {confirm?.type === "delete" ? `למחוק את ״${confirm.label || "הכפתור"}״?` : confirm?.type === "resetAll" ? "להחזיר הכול לברירת מחדל?" : "לצאת בלי לשמור?"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              {confirm?.type === "delete"
                ? "הכפתור יימחק מהרשימה כשתלחצי על שמירה. קבצים שהעלית אליו נשארים באחסון."
                : confirm?.type === "resetAll"
                  ? "כל השינויים שעשית וכל הכפתורים שהוספת יימחקו, והכפתורים של האתר יחזרו כמו שהיו. זה יישמר רק כשתלחצי על שמירה."
                  : "השינויים שעשית עדיין לא נשמרו, ויאבדו אם תצאי עכשיו."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:flex-row-reverse sm:justify-start sm:space-x-0">
            <AlertDialogAction
              className="h-11"
              onClick={() => {
                if (confirm?.type === "delete") setDraft((d) => removeButton(d, confirm.id));
                else if (confirm?.type === "resetAll") setDraft(mergeWithDefaults([], QUICK_BUTTON_DEFAULTS, QUICK_VALIDATE_OPTIONS));
                else if (confirm?.type === "close") onOpenChange(false);
                setConfirm(null);
              }}
            >
              {confirm?.type === "delete" ? "מחיקה" : confirm?.type === "resetAll" ? "החזרה לברירת מחדל" : "יציאה בלי לשמור"}
            </AlertDialogAction>
            <AlertDialogCancel className="mt-0 h-11">{confirm?.type === "close" ? "המשך עריכה" : "ביטול"}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ---- the list ---------------------------------------------------------------------------------------------------------------

function ListView({
  draft,
  sources,
  errors,
  onToggle,
  onMove,
  onEdit,
  onReset,
  onDelete,
  onAdd,
  onResetAll,
}: {
  draft: QuickButton[];
  sources: { storagePreviews: Record<string, string>; topicFirst: Record<string, string | null> };
  errors: string[] | null;
  onToggle: (id: string, on: boolean) => void;
  onMove: (id: string, dir: "up" | "down") => void;
  onEdit: (b: QuickButton) => void;
  onReset: (id: string) => void;
  onDelete: (b: QuickButton) => void;
  onAdd: () => void;
  onResetAll: () => void;
}) {
  const groups = useMemo(() => QUICK_GROUPS.map((g) => ({ ...g, items: buttonsOfGroup(draft, g.id) })).filter((g) => g.items.length > 0), [draft]);
  return (
    <div className="space-y-5">
      <button type="button" onClick={onAdd} className={`${OUTLINE} w-full`} style={{ borderColor: WA.accent, color: WA.accentDark }}>
        <Plus className="h-4 w-4" aria-hidden /> הוספת כפתור
      </button>
      {errors && errors.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          <p className="mb-1 flex items-center gap-1.5 font-semibold">
            <TriangleAlert className="h-4 w-4" aria-hidden /> לא ניתן לשמור
          </p>
          <ul className="list-disc space-y-0.5 pe-5 ps-0">
            {errors.map((e, i) => (
              <li key={i} className="break-words">{e}</li>
            ))}
          </ul>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.id} aria-label={g.label}>
          <h3 className="mb-2 text-sm font-bold" style={{ color: WA.accentDark }}>
            {g.label} <span className="font-normal opacity-60">{g.items.length}</span>
          </h3>
          <ul className="space-y-2">
            {g.items.map((b, i) => {
              const changed = b.builtin && differsFromDefault(b, QUICK_BUTTON_DEFAULTS);
              return (
                <li key={b.id} className={`rounded-xl border bg-white p-2.5 ${b.enabled ? "" : "opacity-70"}`} style={{ borderColor: WA.line }}>
                  <div className="flex items-center gap-3">
                    <QuickThumb button={b} sources={sources} className="h-14 w-14 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-snug break-words" style={{ color: WA.ink }}>
                        {b.label || "כפתור בלי שם"}
                        {b.builtin && <span className="ms-1.5 rounded-full px-1.5 py-0.5 align-middle text-[10px] font-medium" style={{ background: WA.tint, color: WA.accentDark }}>של האתר</span>}
                      </p>
                      <p className="text-xs leading-snug break-words" style={{ color: WA.muted }}>
                        {kindLabel(b.kind)} · {describeSend(b, quickTopicLabel)}
                      </p>
                    </div>
                    <label className="flex shrink-0 cursor-pointer flex-col items-center gap-1 px-1">
                      <span dir="ltr" className="inline-flex">
                        <Switch checked={b.enabled} onCheckedChange={(v) => onToggle(b.id, v)} aria-label={`הצגת הכפתור ${b.label}`} />
                      </span>
                      <span className="text-[10px]" style={{ color: WA.muted }}>{b.enabled ? "מוצג" : "מוסתר"}</span>
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <IconBtn label="הזזה למעלה" disabled={i === 0} onClick={() => onMove(b.id, "up")}>
                      <ChevronUp className="h-5 w-5" />
                    </IconBtn>
                    <IconBtn label="הזזה למטה" disabled={i === g.items.length - 1} onClick={() => onMove(b.id, "down")}>
                      <ChevronDown className="h-5 w-5" />
                    </IconBtn>
                    <span className="flex-1" />
                    {changed && (
                      <button type="button" onClick={() => onReset(b.id)} className="inline-flex h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition hover:bg-black/5" style={{ color: WA.muted }}>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> ברירת מחדל
                      </button>
                    )}
                    {!b.builtin && (
                      <button type="button" onClick={() => onDelete(b)} className="inline-flex h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-red-700 transition hover:bg-red-50">
                        <Trash2 className="h-4 w-4" aria-hidden /> מחיקה
                      </button>
                    )}
                    <button type="button" onClick={() => onEdit(b)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition hover:bg-black/5" style={{ borderColor: WA.line, color: WA.accentDark }}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden /> עריכה
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <div className="flex justify-center pb-1">
        <button type="button" onClick={onResetAll} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition hover:bg-black/5" style={{ color: WA.muted }}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> החזרת הכול לברירת מחדל
        </button>
      </div>
    </div>
  );
}

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-10 w-10 items-center justify-center rounded-lg border transition hover:bg-black/5 disabled:opacity-30"
      style={{ borderColor: WA.line, color: WA.accentDark }}
    >
      {children}
    </button>
  );
}

// ---- the editor of one button -----------------------------------------------------------------------------------------------

function ButtonEditor({
  initial,
  isNew,
  previews,
  setPreview,
  topicCounts,
  onCancel,
  onDone,
}: {
  initial: QuickButton;
  isNew: boolean;
  previews: Record<string, string>;
  setPreview: (path: string, url: string) => void;
  topicCounts: Record<string, number>;
  onCancel: () => void;
  onDone: (b: QuickButton) => void;
}) {
  const [b, setB] = useState<QuickButton>(() => (initial.kind === "photos" && !initial.photos?.length && !initial.topic && isNew ? { ...initial, topic: QUICK_TOPICS[0]?.id } : initial));
  const [photoMode, setPhotoMode] = useState<"topic" | "own">(() => (initial.photos?.length ? "own" : initial.topic || isNew ? "topic" : "own"));
  const [urlText, setUrlText] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (patch: Partial<QuickButton>) => {
    setB((x) => ({ ...x, ...patch }));
    setErrors(null);
  };

  const kind: QuickKind = b.kind;
  const own = b.photos ?? [];

  async function pickFiles(files: File[], target: "media" | "photos") {
    if (!files.length) return;
    setUploading(true);
    setErrors(null);
    try {
      if (target === "media") {
        const up = await uploadQuickMedia(files[0], kind === "video" ? "video" : "image");
        setPreview(up.ref.path, up.previewUrl);
        set({ media: up.ref });
      } else {
        const room = QUICK_LIMITS.customPhotos - own.length;
        const take = files.slice(0, Math.max(room, 0));
        if (files.length > take.length) toast.message(`אפשר עד ${QUICK_LIMITS.customPhotos} תמונות, התמונות העודפות לא נוספו`);
        for (const f of take) {
          const up = await uploadQuickMedia(f, "image");
          setPreview(up.ref.path, up.previewUrl);
          setB((x) => ({ ...x, photos: [...(x.photos ?? []), up.ref] }));
        }
      }
    } catch (e: any) {
      setErrors([e?.message && /[א-ת]/.test(e.message) ? e.message : "העלאת הקובץ נכשלה, נסי שוב"]);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function applyUrl(target: "media" | "photos") {
    const url = urlText.trim();
    const okType = kind === "video" ? isHttpsUrl(url) && /\.(mp4|3gp)$/i.test(safePath(url)) : isImageHttpsUrl(url);
    if (!okType) {
      setUrlError(kind === "video" ? "הכתובת צריכה להתחיל ב־https ולהסתיים ב־mp4" : "הכתובת צריכה להתחיל ב־https ולהסתיים ב־jpg או png");
      return;
    }
    setUrlError(null);
    setUrlText("");
    if (target === "media") set({ media: { type: "url", url } });
    else if (own.length >= QUICK_LIMITS.customPhotos) setUrlError(`אפשר עד ${QUICK_LIMITS.customPhotos} תמונות`);
    else set({ photos: [...own, { type: "url", url }] });
  }

  function done() {
    const candidate: QuickButton = { ...b, label: b.label.trim() };
    if (kind === "photos") {
      if (photoMode === "topic") candidate.photos = undefined;
      else candidate.topic = undefined;
    }
    const r = validateButton(candidate, QUICK_VALIDATE_OPTIONS);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    onDone({ ...r.button, builtin: initial.builtin, enabled: b.enabled, order: b.order });
  }

  const mediaSrc = mediaPreview(b.media, previews);
  const storageName = b.media?.type === "storage" ? (b.media.name ?? "קובץ שהועלה") : null;

  const urlRow = (target: "media" | "photos") => (
    <div className="mt-2">
      <label className="mb-1 block text-xs font-medium" style={{ color: WA.muted }}>או כתובת קובץ מהאינטרנט</label>
      <div className="flex gap-2">
        <input
          dir="ltr"
          inputMode="url"
          className={`${FIELD} min-w-0 flex-1 text-left`}
          style={{ borderColor: WA.line }}
          value={urlText}
          onChange={(e) => {
            setUrlText(e.target.value);
            setUrlError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              applyUrl(target);
            }
          }}
          placeholder="https://…"
        />
        <button type="button" onClick={() => applyUrl(target)} className={OUTLINE} style={{ borderColor: WA.line, color: WA.accentDark }}>
          {target === "photos" ? "הוספה" : "שימוש"}
        </button>
      </div>
      {urlError && <p className="mt-1 text-xs text-red-700">{urlError}</p>}
    </div>
  );

  return (
    <div className="space-y-4 pb-2">
      <p className="flex items-center gap-1.5 text-xs font-medium" style={{ color: WA.muted }}>
        <QuickKindIcon kind={kind} className="h-4 w-4" /> {kindLabel(kind)}
        {initial.builtin && <span className="rounded-full px-1.5 py-0.5 text-[10px]" style={{ background: WA.tint, color: WA.accentDark }}>של האתר</span>}
      </p>

      <div>
        <label htmlFor="qb-label" className="mb-1 block text-sm font-medium">שם הכפתור</label>
        <input id="qb-label" className={FIELD} style={{ borderColor: WA.line }} value={b.label} maxLength={QUICK_LIMITS.label} onChange={(e) => set({ label: e.target.value })} placeholder="למשל: מחירון חוץ" />
      </div>

      <div>
        <label htmlFor="qb-group" className="mb-1 block text-sm font-medium">באיזו לשונית להציג</label>
        <select id="qb-group" className={FIELD} style={{ borderColor: WA.line }} value={b.group} onChange={(e) => set({ group: e.target.value as QuickGroup })}>
          {QUICK_GROUPS.map((g) => (
            <option key={g.id} value={g.id}>{g.label}</option>
          ))}
        </select>
      </div>

      {(kind === "image" || kind === "video") && (
        <div>
          <p className="mb-1 text-sm font-medium">{kind === "image" ? "התמונה" : "הסרטון"}</p>
          <div className="flex items-center gap-3 rounded-xl border bg-white p-2.5" style={{ borderColor: WA.line }}>
            {kind === "image" ? (
              <MediaThumb src={mediaSrc} className="h-20 w-16 shrink-0 rounded-lg" />
            ) : (
              <div className="flex h-20 w-16 shrink-0 items-center justify-center rounded-lg" style={{ background: WA.tint, color: WA.accent }}>
                <QuickKindIcon kind="video" className="h-7 w-7" />
              </div>
            )}
            <p className="min-w-0 flex-1 text-sm break-words" style={{ color: b.media ? WA.ink : WA.muted }} dir="auto">
              {!b.media
                ? kind === "image" ? "עוד לא נבחרה תמונה" : "עוד לא נבחר סרטון"
                : b.media.type === "site" ? (QUICK_IMAGE_PRESETS.find((p) => p.path === (b.media as { path: string }).path)?.label ?? "קובץ של האתר")
                : b.media.type === "url" ? "קובץ מכתובת באינטרנט"
                : `${storageName}${b.media.size ? ` · ${(b.media.size / (1024 * 1024)).toFixed(1)}MB` : ""}`}
            </p>
          </div>

          {kind === "image" && (
            <div className="mt-2">
              <p className="mb-1 text-xs font-medium" style={{ color: WA.muted }}>מחירון מעוצב של האתר</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_IMAGE_PRESETS.map((p) => {
                  const on = b.media?.type === "site" && b.media.path === p.path;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => set({ media: { type: "site", path: p.path } })}
                      className="h-10 rounded-full px-3.5 text-sm font-medium transition"
                      style={on ? { background: WA.accentDark, color: "#fff" } : { background: WA.tint, color: WA.accentDark }}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-2">
            <input
              ref={fileRef}
              type="file"
              accept={kind === "image" ? "image/jpeg,image/png" : "video/mp4,video/3gpp"}
              className="hidden"
              onChange={(e) => pickFiles(Array.from(e.target.files ?? []), "media")}
            />
            <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className={OUTLINE} style={{ borderColor: WA.line, color: WA.accentDark }}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
              {kind === "image" ? "העלאת תמונה מהמחשב" : "העלאת סרטון מהמחשב"}
            </button>
            <p className="mt-1.5 text-xs" style={{ color: WA.muted }}>
              {kind === "image" ? (
                <>קובץ <bdi>jpg</bdi> או <bdi>png</bdi>, עד <bdi>5MB</bdi></>
              ) : (
                <>קובץ <bdi>mp4</bdi>, עד <bdi>16MB</bdi></>
              )}
            </p>
            {urlRow("media")}
          </div>
        </div>
      )}

      {kind === "photos" && (
        <div>
          <div className="mb-2 grid grid-cols-2 gap-1.5 rounded-xl p-1" style={{ background: WA.tint }} role="radiogroup" aria-label="מקור התמונות">
            {(
              [
                ["topic", "תמונות מהקטגוריה"],
                ["own", "התמונות שלי"],
              ] as const
            ).map(([id, text]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={photoMode === id}
                onClick={() => {
                  setPhotoMode(id);
                  setErrors(null);
                  if (id === "topic" && !b.topic) setB((x) => ({ ...x, topic: QUICK_TOPICS[0]?.id }));
                }}
                className="h-10 rounded-lg text-sm font-medium transition"
                style={photoMode === id ? { background: "#fff", color: WA.accentDark, boxShadow: "0 1px 2px rgba(0,0,0,.12)" } : { color: WA.accentDark }}
              >
                {text}
              </button>
            ))}
          </div>

          {photoMode === "topic" ? (
            <div>
              <label htmlFor="qb-topic" className="mb-1 block text-sm font-medium">קטגוריה</label>
              <select id="qb-topic" className={FIELD} style={{ borderColor: WA.line }} value={b.topic ?? ""} onChange={(e) => set({ topic: e.target.value })}>
                {QUICK_TOPICS.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
              {b.topic && (
                <p className="mt-1.5 text-xs" style={{ color: (topicCounts[b.topic] ?? 0) >= QUICK_LIMITS.topicPhotos ? WA.muted : "#92400e" }}>
                  {(topicCounts[b.topic] ?? 0) >= QUICK_LIMITS.topicPhotos
                    ? `יישלחו ${QUICK_LIMITS.topicPhotos} תמונות מהקטגוריה`
                    : `בקטגוריה הזו יש כרגע ${topicCounts[b.topic] ?? 0} תמונות, ורק הן יישלחו. אפשר להוסיף עוד בגלריות האתר או לבחור ״התמונות שלי״.`}
                </p>
              )}
            </div>
          ) : (
            <div>
              <p className="mb-1.5 text-sm font-medium">התמונות שלי ({own.length} מתוך {QUICK_LIMITS.customPhotos})</p>
              {own.length > 0 && (
                <ul className="mb-2 grid grid-cols-4 gap-2 sm:grid-cols-5">
                  {own.map((ref, i) => (
                    <li key={`${i}-${ref.type === "url" ? ref.url : ref.type === "site" ? ref.path : ref.path}`} className="relative">
                      <MediaThumb src={mediaPreview(ref, previews)} className="aspect-square w-full rounded-lg" />
                      <button
                        type="button"
                        aria-label="הסרת התמונה"
                        onClick={() => set({ photos: own.filter((_, k) => k !== i) })}
                        className="absolute -end-1.5 -top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white text-red-700 shadow ring-1 ring-black/10"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <input ref={fileRef} type="file" accept="image/jpeg,image/png" multiple className="hidden" onChange={(e) => pickFiles(Array.from(e.target.files ?? []), "photos")} />
              <button
                type="button"
                disabled={uploading || own.length >= QUICK_LIMITS.customPhotos}
                onClick={() => fileRef.current?.click()}
                className={OUTLINE}
                style={{ borderColor: WA.line, color: WA.accentDark }}
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
                העלאת תמונות מהמחשב
              </button>
              <p className="mt-1.5 text-xs" style={{ color: WA.muted }}>
                קבצי <bdi>jpg</bdi> או <bdi>png</bdi>, עד <bdi>5MB</bdi> לכל תמונה
              </p>
              {urlRow("photos")}
            </div>
          )}
        </div>
      )}

      {kind === "link" && (
        <>
          <div>
            <label htmlFor="qb-url" className="mb-1 block text-sm font-medium">כתובת האתר</label>
            <input id="qb-url" dir="ltr" inputMode="url" className={`${FIELD} text-left`} style={{ borderColor: WA.line }} value={b.url ?? ""} onChange={(e) => set({ url: e.target.value.trim() })} placeholder="https://…" />
          </div>
          <div>
            <label htmlFor="qb-linktext" className="mb-1 block text-sm font-medium">משפט לפני הקישור (לא חובה)</label>
            <textarea id="qb-linktext" rows={2} className={AREA} style={{ borderColor: WA.line }} value={b.text ?? ""} maxLength={QUICK_LIMITS.text} onChange={(e) => set({ text: e.target.value })} />
          </div>
        </>
      )}

      {kind === "text" && (
        <div>
          <label htmlFor="qb-text" className="mb-1 block text-sm font-medium">ההודעה</label>
          <textarea id="qb-text" rows={6} className={AREA} style={{ borderColor: WA.line }} value={b.text ?? ""} maxLength={QUICK_LIMITS.text} onChange={(e) => set({ text: e.target.value })} />
        </div>
      )}

      {(kind === "image" || kind === "video" || kind === "photos") && (
        <div>
          <label htmlFor="qb-caption" className="mb-1 block text-sm font-medium">כיתוב (לא חובה)</label>
          <textarea id="qb-caption" rows={2} className={AREA} style={{ borderColor: WA.line }} value={b.caption ?? ""} maxLength={QUICK_LIMITS.caption} onChange={(e) => set({ caption: e.target.value })} />
          <p className="mt-1 text-xs" style={{ color: WA.muted }}>
            {kind === "photos" ? "הכיתוב מופיע רק על התמונה הראשונה." : "בלי כיתוב, נשלח רק הקובץ."}
          </p>
        </div>
      )}

      {errors && errors.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          <ul className="list-disc space-y-0.5 pe-5 ps-0">
            {errors.map((e, i) => (
              <li key={i} className="break-words">{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={done} disabled={uploading} className={`${PRIMARY} sm:min-w-32`} style={{ background: WA.accentDark }}>
          אישור
        </button>
        <button type="button" onClick={onCancel} className={OUTLINE} style={{ borderColor: WA.line, color: WA.accentDark }}>
          <ArrowRight className="h-4 w-4" aria-hidden /> חזרה בלי לשנות
        </button>
      </div>
    </div>
  );
}

function safePath(u: string): string {
  try {
    return new URL(u).pathname;
  } catch {
    return "";
  }
}
