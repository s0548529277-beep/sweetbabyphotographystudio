// "כפתורים מוכנים" in /admin/whatsapp: a sheet (bottom sheet on a phone, a dialog on a computer) with tabs per group
// (מחירונים / תמונות / סרטונים / קישורים / טקסט) and a thumbnail for every button. A tap shows a small preview with
// "שליחה ל<שם>" and "ביטול"; the send itself reuses the screen's own send functions, one message after the other, so every
// message is saved in the conversation like any other. Everything on this screen is Hebrew.
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowRight, Loader2, Settings2, Send, TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { sendWhatsAppMediaAdmin, sendWhatsAppMessageAdmin } from "@/lib/admin-whatsapp.functions";
import { prepareQuickSend } from "@/lib/whatsapp-quick-buttons.functions";
import { hebrewSendError } from "@/lib/whatsapp-errors";
import {
  buildLinkMessage,
  buttonsOfGroup,
  describeSend,
  groupsWithButtons,
  runSendSteps,
  type PreparedStep,
  type QuickButton,
  type QuickGroup,
} from "@/lib/whatsapp-quick-buttons";
import { quickTopicLabel } from "@/lib/whatsapp-quick-buttons-defaults";
import { WA_MICHAL as WA } from "@/lib/chat-look";
import { QUICK_BUTTONS_QUERY_KEY, QuickKindIcon, QuickThumb, useQuickButtonsState } from "@/components/WhatsAppQuickBits";
import { WhatsAppQuickButtonsManager } from "@/components/WhatsAppQuickButtonsManager";

/** A bottom sheet on a phone, a centred dialog from `sm` up. */
export const QUICK_SHEET_CLASS =
  "grid-cols-[minmax(0,1fr)] inset-x-0 bottom-0 top-auto left-0 w-full max-w-none translate-x-0 translate-y-0 rounded-t-2xl rounded-b-none p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[88dvh] " +
  "sm:left-[50%] sm:top-[50%] sm:bottom-auto sm:inset-x-auto sm:w-full sm:max-w-2xl sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-lg sm:p-6 sm:max-h-[85dvh]";

export function WhatsAppQuickButtons({
  open,
  onOpenChange,
  phone,
  customerName,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The open conversation (null = nothing to send to yet). */
  phone: string | null;
  /** How the customer is shown ("דנה" or her number). */
  customerName: string;
  /** Called after something went out (also after a send that stopped half way), so the conversation can refresh. */
  onSent: () => void;
}) {
  const qc = useQueryClient();
  const state = useQuickButtonsState(open);
  const prepare = useServerFn(prepareQuickSend);
  const sendText = useServerFn(sendWhatsAppMessageAdmin);
  const sendMedia = useServerFn(sendWhatsAppMediaAdmin);

  const [group, setGroup] = useState<QuickGroup | null>(null);
  const [picked, setPicked] = useState<QuickButton | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);

  const buttons = state.data?.buttons ?? [];
  const groups = useMemo(() => groupsWithButtons(buttons, true), [buttons]);
  const activeGroup: QuickGroup | null = groups.some((g) => g.id === group) ? group : (groups[0]?.id ?? null);
  const shown = activeGroup ? buttonsOfGroup(buttons, activeGroup, true) : [];
  const sources = { storagePreviews: state.data?.storagePreviews ?? {}, topicFirst: state.data?.topicFirst ?? {} };

  // a fresh open starts on the list, not on the last preview
  useEffect(() => {
    if (open) {
      setPicked(null);
      setProblem(null);
      setProgress(null);
    }
  }, [open]);

  const close = (v: boolean) => {
    if (!v && busy) return; // never walk away from a send that is half way
    onOpenChange(v);
  };

  async function send() {
    if (!picked || !phone || busy) return;
    const target = phone;
    const targetName = customerName;
    setBusy(true);
    setProblem(null);
    setProgress(null);
    let prepared: Awaited<ReturnType<typeof prepare>>;
    try {
      prepared = await prepare({ data: { buttonId: picked.id } });
    } catch (e) {
      const text = hebrewSendError(e, "לא הצלחתי להכין את השליחה");
      setProblem(text);
      toast.error(text);
      setBusy(false);
      return;
    }
    setProgress({ sent: 0, total: prepared.steps.length });
    const run = await runSendSteps<PreparedStep>(
      prepared.steps,
      async (step) => {
        if (step.type === "text") {
          await sendText({ data: { phone: target, body: step.text ?? "" } });
          return;
        }
        await sendMedia({
          data: {
            phone: target,
            mediaUrl: step.url ?? "",
            mediaType: step.type,
            ...(step.caption ? { caption: step.caption } : {}),
            ...(step.filename ? { filename: step.filename } : {}),
            ...(step.mime ? { mimeType: step.mime } : {}),
          },
        });
      },
      {
        errorText: (e) => hebrewSendError(e, "השליחה נכשלה"),
        onProgress: (sent, total) => setProgress({ sent, total }),
      },
    );
    setBusy(false);
    if (run.sent > 0) onSent();
    if (run.error) {
      setProblem(run.error);
      toast.error(run.error);
      return;
    }
    toast.success(`נשלח ל${targetName}: ${prepared.summary}`);
    setPicked(null);
    setProgress(null);
    onOpenChange(false);
  }

  const topicCount = picked?.kind === "photos" && !picked.photos?.length && picked.topic ? (state.data?.topicCounts[picked.topic] ?? 0) : null;
  const caption = picked?.caption?.trim();
  const messageText = picked ? (picked.kind === "link" ? buildLinkMessage(picked) : picked.kind === "text" ? (picked.text ?? "") : "") : "";

  return (
    <>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent dir="rtl" className={QUICK_SHEET_CLASS}>
          <DialogHeader className="pr-7 text-right sm:text-right">
            <DialogTitle className="text-lg leading-tight" style={{ color: WA.accentDark }}>
              כפתורים מוכנים
            </DialogTitle>
            <DialogDescription className="text-right break-words">
              שליחה בלחיצה אחת {phone ? <>ל<bdi className="font-medium text-foreground">{customerName}</bdi></> : "— קודם פותחים שיחה"}
            </DialogDescription>
          </DialogHeader>

          {!picked && (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="סוגי כפתורים">
                {groups.map((g) => {
                  const on = g.id === activeGroup;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => setGroup(g.id)}
                      className="h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-medium transition"
                      style={on ? { background: WA.accentDark, color: "#fff" } : { background: WA.tint, color: WA.accentDark }}
                    >
                      {g.label} <span className="opacity-70">{g.count}</span>
                    </button>
                  );
                })}
              </div>

              {state.isLoading && (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> טוענת את הכפתורים…
                </div>
              )}
              {state.isError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                  לא הצלחתי לטעון את הכפתורים.{" "}
                  <button type="button" className="font-medium underline underline-offset-2" onClick={() => state.refetch()}>
                    ניסיון חוזר
                  </button>
                </div>
              )}
              {state.data && !groups.length && (
                <p className="py-8 text-center text-sm text-muted-foreground">אין כפתורים מוצגים. אפשר להפעיל או להוסיף כפתורים ב״ניהול כפתורים״.</p>
              )}

              {shown.length > 0 && (
                <ul className="grid grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3" style={{ maxHeight: "min(60dvh, 30rem)" }}>
                  {shown.map((b) => (
                    <li key={b.id} className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPicked(b);
                          setProblem(null);
                        }}
                        className="flex h-full w-full min-w-0 flex-col overflow-hidden rounded-xl border bg-white text-right transition hover:shadow-md active:scale-[.98]"
                        style={{ borderColor: WA.line }}
                      >
                        <QuickThumb button={b} sources={sources} className="aspect-[4/3] w-full" />
                        <span className="block px-2.5 pt-2 text-sm font-semibold leading-snug break-words" style={{ color: WA.ink }}>
                          {b.label}
                        </span>
                        <span className="block px-2.5 pb-2.5 pt-0.5 text-[11px] leading-snug break-words" style={{ color: WA.muted }}>
                          {describeSend(b, quickTopicLabel)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex border-t pt-3" style={{ borderColor: WA.line }}>
                <button
                  type="button"
                  onClick={() => setManagerOpen(true)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition hover:bg-black/5"
                  style={{ color: WA.accentDark, borderColor: WA.line }}
                >
                  <Settings2 className="h-4 w-4" aria-hidden /> ניהול כפתורים
                </button>
              </div>
            </>
          )}

          {picked && (
            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  if (!busy) setPicked(null);
                }}
                disabled={busy}
                className="inline-flex h-10 w-fit items-center gap-1.5 text-sm font-medium disabled:opacity-50"
                style={{ color: WA.accentDark }}
              >
                <ArrowRight className="h-4 w-4" aria-hidden /> חזרה לכל הכפתורים
              </button>

              <div className="flex items-start gap-3">
                <QuickThumb button={picked} sources={sources} fit="contain" className="h-28 w-24 shrink-0 rounded-lg sm:h-36 sm:w-32" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-base font-semibold leading-snug break-words" style={{ color: WA.ink }}>
                    <QuickKindIcon kind={picked.kind} className="h-4 w-4 shrink-0 opacity-70" />
                    {picked.label}
                  </p>
                  <p className="mt-0.5 text-sm break-words" style={{ color: WA.muted }}>
                    {describeSend(picked, quickTopicLabel)}
                    {topicCount !== null && topicCount > 0 && ` · כרגע ${topicCount} בקטגוריה`}
                  </p>
                  {picked.kind === "video" && picked.media?.type === "storage" && picked.media.size ? (
                    <p className="mt-0.5 text-xs" style={{ color: WA.muted }}>
                      {(picked.media.size / (1024 * 1024)).toFixed(1)}MB
                    </p>
                  ) : null}
                </div>
              </div>

              {(messageText || caption) && (
                <div className="rounded-xl p-3 text-sm leading-relaxed whitespace-pre-wrap break-words" dir="auto" style={{ background: WA.bubbleOut, color: WA.ink }}>
                  {messageText || caption}
                </div>
              )}
              {messageText && caption && (
                <div className="rounded-xl p-3 text-sm leading-relaxed whitespace-pre-wrap break-words" dir="auto" style={{ background: WA.bubbleOut, color: WA.ink }}>
                  {caption}
                </div>
              )}

              {topicCount === 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>אין כרגע תמונות בקטגוריה הזו. אפשר לבחור תמונות משלך ב״ניהול כפתורים״.</span>
                </div>
              )}
              {topicCount !== null && topicCount > 0 && topicCount < 10 && (
                <p className="text-xs" style={{ color: WA.muted }}>
                  בקטגוריה הזו יש כרגע {topicCount} תמונות, ואלה יישלחו.
                </p>
              )}
              {problem && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span className="break-words">{problem}</span>
                </div>
              )}

              {busy && progress && (
                <div aria-live="polite">
                  <p className="text-sm" style={{ color: WA.ink }}>
                    {progress.total > 1 ? `שולחת תמונה ${Math.min(progress.sent + 1, progress.total)} מתוך ${progress.total}…` : "שולחת…"}
                  </p>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full" style={{ background: WA.tint }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.round((progress.sent / Math.max(progress.total, 1)) * 100)}%`, background: WA.accent }} />
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={send}
                  disabled={busy || !phone || topicCount === 0}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold text-white transition disabled:opacity-50"
                  style={{ background: WA.accentDark }}
                >
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5" aria-hidden />}
                  <span className="min-w-0 break-words">שליחה ל<bdi>{customerName}</bdi></span>
                </button>
                <button
                  type="button"
                  onClick={() => setPicked(null)}
                  disabled={busy}
                  className="h-12 rounded-xl border px-5 text-base font-medium transition hover:bg-black/5 disabled:opacity-50 sm:w-32"
                  style={{ borderColor: WA.line, color: WA.accentDark }}
                >
                  ביטול
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <WhatsAppQuickButtonsManager
        open={managerOpen}
        onOpenChange={setManagerOpen}
        state={state.data ?? null}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: QUICK_BUTTONS_QUERY_KEY });
        }}
      />
    </>
  );
}
