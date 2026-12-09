import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Send,
  Paperclip,
  Sticker,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  CheckCheck,
  Check,
  AlertCircle,
  UserRound,
  ArrowRight,
  Search,
  Mic,
  Video as VideoIcon,
  Bot,
  PenLine,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { uploadMediaToStorage } from "@/lib/whatsapp-upload";
import { EmojiPicker } from "@/components/EmojiPicker";
import {
  getWhatsAppConfigStatus,
  listWhatsAppConversations,
  listWhatsAppThread,
  sendWhatsAppMessageAdmin,
  sendWhatsAppMediaAdmin,
  sendWhatsAppTemplateAdmin,
  getWhatsAppBotHandoff,
  resumeWhatsAppBot,
} from "@/lib/admin-whatsapp.functions";
import { labelForBusinessPhone } from "@/lib/whatsapp-numbers";
import { explainWhatsAppFailure, incomingTypeLabel } from "@/lib/whatsapp-errors";
import { WHATSAPP_TEMPLATES, findWhatsAppTemplate, templateDefaultParams } from "@/lib/whatsapp-templates";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { WhatsAppMedia } from "@/components/WhatsAppMedia";
import { AdminPageHeader } from "@/components/admin/AdminUI";
import { WhatsAppRecorder, useRecordingSupport } from "@/components/WhatsAppRecorder";
import { previewOfMessage, senderKind } from "@/lib/whatsapp-inbox";
import type { RecordKind } from "@/lib/whatsapp-recording";

export const Route = createFileRoute("/_authenticated/admin/whatsapp")({
  // ?phone=972... opens that conversation (used by the "new messages" card on the admin home).
  // The router parses a bare number in the address (?phone=972501234567) as a NUMBER, a quoted one as text: accept both
  // (the "unanswered" mail links the plain form).
  validateSearch: (s: Record<string, unknown>): { phone?: string } => {
    const raw = typeof s.phone === "number" ? String(s.phone) : typeof s.phone === "string" ? s.phone : "";
    return { phone: /^\d{6,20}$/.test(raw) ? raw : undefined };
  },
  component: WhatsAppAdmin,
});

type Msg = {
  id: string;
  direction: "in" | "out";
  phone: string;
  contact_name: string | null;
  body: string | null;
  media_url: string | null;
  media_type: "image" | "video" | "document" | "audio" | null;
  media_filename?: string | null;
  media_mime?: string | null;
  /** "bot" / "bot_handoff" / "admin" for outgoing messages, empty for old rows and incoming ones. */
  sent_by?: string | null;
  status: string;
  error: string | null;
  created_at: string;
};

/**
 * Ready-made message templates — one click drops the text into the composer
 * for a final edit before sending. These work for replies inside Meta's 24h
 * window; initiating a first contact to someone who never wrote in requires
 * a Meta-approved template (created in Meta Business Suite, not from code),
 * and these texts double as the copy to submit there.
 */
const MESSAGE_TEMPLATES: { label: string; text: string }[] = [
  {
    label: "אישור הזמנה",
    text: "היי {שם} 💗\nמאשרת שההזמנה שלך נקלטה אצלנו בסטודיו!\n📅 תאריך: {תאריך}\n🕐 שעה: {שעה}\n\nאשלח לך לפני המועד את כל הפרטים להגעה. אם צריך לשנות משהו — אני כאן.\nמיכל | Sweetbaby 📸",
  },
  {
    label: "חזרה ללקוחה שהשאירה פרטים",
    text: "היי {שם} 💗\nקיבלתי את הפנייה שלך באתר ורציתי לחזור אליך אישית.\nאשמח לשמוע קצת יותר — איזה סוג צילום מעניין אותך ולאיזה תאריך חשבת? ככה אוכל לבדוק לך זמינות ולהתאים בדיוק את מה שמתאים לך.\nמיכל | Sweetbaby 📸",
  },
];

function StatusIcon({ status }: { status: string }) {
  if (status === "failed") return <AlertCircle className="h-3.5 w-3.5 text-destructive" />;
  if (status === "read") return <CheckCheck className="h-3.5 w-3.5 text-blue-500" />;
  if (status === "delivered") return <CheckCheck className="h-3.5 w-3.5 text-muted-foreground" />;
  return <Check className="h-3.5 w-3.5 text-muted-foreground" />;
}

function WhatsAppAdmin() {
  const qc = useQueryClient();
  const fetchConfig = useServerFn(getWhatsAppConfigStatus);
  const fetchConvos = useServerFn(listWhatsAppConversations);
  const fetchThread = useServerFn(listWhatsAppThread);
  const doSendText = useServerFn(sendWhatsAppMessageAdmin);
  const doSendMedia = useServerFn(sendWhatsAppMediaAdmin);
  const fetchHandoff = useServerFn(getWhatsAppBotHandoff);
  const doResumeBot = useServerFn(resumeWhatsAppBot);
  const doSendTemplate = useServerFn(sendWhatsAppTemplateAdmin);

  const config = useQuery({ queryKey: ["whatsapp-config"], queryFn: () => fetchConfig({}) });
  const convos = useQuery({
    queryKey: ["whatsapp-conversations"],
    queryFn: () => fetchConvos({}),
    refetchInterval: 15000,
  });

  const search = Route.useSearch();
  const [activePhone, setActivePhone] = useState<string | null>(search.phone ?? null);
  // Phone layout: the list and the conversation are two separate screens (below md only one is shown); on a computer both stay side by side and this flag is ignored.
  const [showThread, setShowThread] = useState(false);
  useEffect(() => {
    if (!activePhone && convos.data?.length) setActivePhone((convos.data[0] as any).phone);
  }, [convos.data, activePhone]);
  // Arrived from a link with ?phone=...: show that conversation (on a phone, the conversation screen).
  useEffect(() => {
    if (search.phone) {
      setActivePhone(search.phone);
      setShowThread(true);
    }
  }, [search.phone]);

  const thread = useQuery({
    queryKey: ["whatsapp-thread", activePhone],
    queryFn: () => fetchThread({ data: { phone: activePhone! } }),
    enabled: !!activePhone,
    refetchInterval: activePhone ? 10000 : false,
  });

  const handoff = useQuery({
    queryKey: ["whatsapp-handoff", activePhone],
    queryFn: () => fetchHandoff({ data: { phone: activePhone! } }),
    enabled: !!activePhone,
    refetchInterval: activePhone ? 10000 : false,
  });
  const [resuming, setResuming] = useState(false);
  const resumeBot = async () => {
    if (!activePhone) return;
    setResuming(true);
    try {
      await doResumeBot({ data: { phone: activePhone } });
      qc.invalidateQueries({ queryKey: ["whatsapp-handoff", activePhone] });
    } catch (e: any) {
      toast.error(e?.message ?? "הפעלה מחדש נכשלה");
    } finally {
      setResuming(false);
    }
  };

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // "New conversation" via an approved template — the only legal way to
  // message a number that hasn't written in within WhatsApp's 24h window.
  const [newConvoOpen, setNewConvoOpen] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [newTemplateId, setNewTemplateId] = useState(WHATSAPP_TEMPLATES[0]?.id ?? "");
  const [newParams, setNewParams] = useState<Record<string, string>>(() => templateDefaultParams(WHATSAPP_TEMPLATES[0]?.id ?? ""));
  const [sendingTemplate, setSendingTemplate] = useState(false);
  const newTemplate = findWhatsAppTemplate(newTemplateId);

  const sendNewConversation = async () => {
    if (!newPhone.trim() || !newTemplate) return;
    if (newTemplate.params.some((p) => !newParams[p.key]?.trim())) {
      toast.error("יש למלא את כל השדות");
      return;
    }
    setSendingTemplate(true);
    try {
      const { phone } = await doSendTemplate({
        data: {
          phone: newPhone.trim(),
          templateId: newTemplate.id,
          params: newTemplate.params.map((p) => newParams[p.key].trim()),
        },
      });
      toast.success("ההודעה נשלחה");
      setNewConvoOpen(false);
      setNewPhone("");
      setNewParams(templateDefaultParams(newTemplateId));
      qc.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
      setActivePhone(phone);
      setShowThread(true);
    } catch (e: any) {
      toast.error(e?.message ?? "השליחה נכשלה");
    } finally {
      setSendingTemplate(false);
    }
  };

  useEffect(() => {
    // block: "nearest" scrolls only the message box, not the whole page (matters on a phone, where the page itself scrolls).
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [thread.data, showThread]);

  const refreshAfterSend = () => {
    qc.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
    qc.invalidateQueries({ queryKey: ["whatsapp-thread", activePhone] });
  };

  const sendText = async () => {
    if (!activePhone || !draft.trim()) return;
    setSending(true);
    try {
      await doSendText({ data: { phone: activePhone, body: draft.trim() } });
      setDraft("");
      refreshAfterSend();
    } catch (e: any) {
      toast.error(e?.message ?? "השליחה נכשלה");
    } finally {
      setSending(false);
    }
  };

  const stickerInputRef = useRef<HTMLInputElement>(null);

  // Recording a voice note / a short video in the browser (buttons appear only where the browser can record a format WhatsApp accepts).
  const recordingSupport = useRecordingSupport();
  const [recording, setRecording] = useState<RecordKind | null>(null);
  useEffect(() => setRecording(null), [activePhone]);

  /** Uploads and sends a finished recording. Throws on failure so the recorder keeps the file and she can try again. */
  const sendRecording = async (file: File) => {
    if (!activePhone) return;
    try {
      const { url, type, filename, mime } = await uploadMediaToStorage(file);
      const caption = type === "video" ? draft.trim() || undefined : undefined;
      await doSendMedia({ data: { phone: activePhone, mediaUrl: url, mediaType: type, caption, filename, mimeType: mime } });
      if (caption) setDraft("");
      refreshAfterSend();
    } catch (e: any) {
      toast.error(e?.message ?? "שליחת ההקלטה נכשלה");
      throw e;
    }
  };

  /** Sends one or more files in order; the text in the box becomes the caption of the first file that can carry one. */
  const sendFiles = async (files: File[], asSticker = false) => {
    if (!activePhone || !files.length) return;
    setSending(true);
    let captionUsed = false;
    try {
      for (let i = 0; i < files.length; i++) {
        if (files.length > 1) toast.message(`שולחת קובץ ${i + 1} מתוך ${files.length}…`);
        const { url, type, filename, mime } = await uploadMediaToStorage(files[i], asSticker);
        const canCaption = type === "image" || type === "video" || type === "document";
        const caption = !captionUsed && canCaption ? draft.trim() || undefined : undefined;
        await doSendMedia({
          data: { phone: activePhone, mediaUrl: url, mediaType: type, caption, filename, mimeType: mime },
        });
        if (caption) captionUsed = true;
      }
      if (captionUsed) setDraft("");
      refreshAfterSend();
    } catch (e: any) {
      toast.error(e?.message ?? "שליחת הקובץ נכשלה");
      refreshAfterSend();
    } finally {
      setSending(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (stickerInputRef.current) stickerInputRef.current.value = "";
    }
  };

  const insertEmoji = (emoji: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? start;
    setDraft(draft.slice(0, start) + emoji + draft.slice(end));
    const pos = start + emoji.length;
    requestAnimationFrame(() => {
      try {
        inputRef.current?.setSelectionRange(pos, pos);
      } catch {
        // the field may not be focusable — the emoji is already in the text
      }
    });
  };

  // ---- Clarity helpers -------------------------------------------------
  const [filter, setFilter] = useState<"all" | "waiting" | "bot" | "failed">("all");
  const [searchText, setSearchText] = useState("");

  /** Newest failed outgoing message in the last 3 days (conversation list holds each number's newest message) — drives the red "sending is not working" banner. */
  const sendProblem = useMemo(() => {
    const rows = ((convos.data ?? []) as any[]).filter(
      (r) =>
        r.direction === "out" &&
        r.status === "failed" &&
        Date.now() - new Date(r.created_at).getTime() < 3 * 24 * 3600 * 1000,
    );
    if (!rows.length) return null;
    rows.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
    return { count: rows.length, reason: explainWhatsAppFailure(rows[0].error) };
  }, [convos.data]);

  const waitingCount = useMemo(
    () => ((convos.data ?? []) as any[]).filter((r) => r.direction === "in").length,
    [convos.data],
  );
  const failedCount = useMemo(
    () => ((convos.data ?? []) as any[]).filter((r) => r.direction === "out" && r.status === "failed").length,
    [convos.data],
  );
  const botCount = useMemo(
    () => ((convos.data ?? []) as any[]).filter((r) => senderKind(r) === "bot" || senderKind(r) === "bot_handoff").length,
    [convos.data],
  );
  const visibleConvos = useMemo(() => {
    let rows = (convos.data ?? []) as any[];
    if (filter === "waiting") rows = rows.filter((r) => r.direction === "in");
    else if (filter === "bot") rows = rows.filter((r) => senderKind(r) === "bot" || senderKind(r) === "bot_handoff");
    else if (filter === "failed") rows = rows.filter((r) => r.direction === "out" && r.status === "failed");
    const q = searchText.trim().toLowerCase();
    if (q) {
      rows = rows.filter((r) =>
        `${r.contact_name ?? ""} ${r.phone ?? ""} ${r.body ?? ""} ${r.media_filename ?? ""}`.toLowerCase().includes(q),
      );
    }
    return rows;
  }, [convos.data, filter, searchText]);

  /** WhatsApp only allows free-form messages within 24h of the customer's last message; after that only an approved template works. Evaluated once the thread has loaded. */
  const windowClosed = useMemo(() => {
    if (!activePhone || thread.data === undefined) return false;
    const incoming = ((thread.data ?? []) as unknown as Msg[]).filter((m) => m.direction === "in");
    if (!incoming.length) return true;
    const last = new Date(incoming[incoming.length - 1].created_at).getTime();
    return Date.now() - last > 24 * 3600 * 1000;
  }, [thread.data, activePhone]);

  const openTemplateForActive = () => {
    if (activePhone) setNewPhone(activePhone);
    setNewConvoOpen(true);
  };

  const activeName = useMemo(() => {
    const row = (convos.data ?? []).find((c: any) => c.phone === activePhone) as any;
    return row?.contact_name || activePhone || "";
  }, [convos.data, activePhone]);

  const activeBusinessLabel = useMemo(() => {
    const row = (convos.data ?? []).find((c: any) => c.phone === activePhone) as any;
    return labelForBusinessPhone(row?.business_phone);
  }, [convos.data, activePhone]);

  return (
    <div dir="rtl" className="kind-michal space-y-4 sm:space-y-5">
      <AdminPageHeader
        icon={MessageSquare}
        title="וואטסאפ"
        description={
          <span className="hidden sm:inline">קבלה ושליחה של הודעות, תמונות וסרטונים — ישירות מכאן, בלי טלפון חכם</span>
        }
        actions={
          <Button variant="outline" className="rounded-full gap-2 shrink-0" onClick={() => setNewConvoOpen(true)}>
            <MessageSquarePlus className="h-4 w-4" /> שיחה חדשה
          </Button>
        }
      />

      <Dialog open={newConvoOpen} onOpenChange={setNewConvoOpen}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>פתיחת שיחה חדשה</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground -mt-2">
            למספר שלא כתב אלייך קודם — חייבים תבנית מאושרת (ולא טקסט חופשי), לפי מדיניות וואטסאפ.
          </p>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">מספר טלפון</label>
              <input
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="054-1234567"
                dir="ltr"
                className="w-full h-11 md:h-10 rounded-xl border border-input bg-background px-3 text-base md:text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">תבנית</label>
              <Select
                value={newTemplateId}
                onValueChange={(v) => {
                  setNewTemplateId(v);
                  setNewParams(templateDefaultParams(v));
                }}
              >
                <SelectTrigger className="rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WHATSAPP_TEMPLATES.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {newTemplate?.params.map((p) => (
              <div key={p.key}>
                <label className="text-xs text-muted-foreground mb-1 block">{p.label}</label>
                <input
                  value={newParams[p.key] ?? ""}
                  onChange={(e) => setNewParams((prev) => ({ ...prev, [p.key]: e.target.value }))}
                  className="w-full h-11 md:h-10 rounded-xl border border-input bg-background px-3 text-base md:text-sm"
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={sendNewConversation} disabled={sendingTemplate} className="rounded-full gap-2">
              {sendingTemplate ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              שליחה
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {config.data && !config.data.configured && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-sm text-amber-900 space-y-2">
          <p className="font-semibold">וואטסאפ עדיין לא מחובר</p>
          <p>
            כדי להפעיל, חברי את חשבון הוואטסאפ ביזנס דרך הגדרות הפרויקט ← Connectors ← WhatsApp
            Business. אחרי החיבור, שליחה וקבלה של הודעות עובדות ישירות מכאן — בלי הגדרות נוספות.
          </p>
        </div>
      )}

      {config.data?.configured &&
        (sendProblem ? (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-900 space-y-1">
            <p className="font-semibold">⚠️ שליחת הודעות לא עובדת כרגע</p>
            <p>{sendProblem.reason}</p>
            <p className="text-xs text-red-800/80">
              {sendProblem.count} שיחות עם הודעה אחרונה שנכשלה. קבלת הודעות מלקוחות ממשיכה לעבוד.
            </p>
          </div>
        ) : (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2.5 text-sm text-emerald-900">
            ✅ אין כשלונות שליחה ב-3 הימים האחרונים
          </div>
        ))}

      <div className="grid grid-rows-[minmax(0,1fr)] md:grid-rows-none md:grid-cols-[280px_1fr] gap-0 bg-card rounded-2xl border border-primary/5 overflow-hidden h-[calc(100dvh-13rem)] min-h-[420px] md:h-auto md:min-h-[520px]">
        <div className={`min-h-0 min-w-0 border-l border-primary/5 overflow-y-auto overflow-x-hidden h-full md:h-auto md:max-h-[70vh] ${showThread ? "hidden md:block" : "block"}`}>
          <div className="sticky top-0 bg-card z-10 border-b border-primary/5">
            <div className="p-2.5 pb-1.5">
              <div className="relative">
                <Search className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="חיפוש שם, מספר או הודעה"
                  className="w-full h-10 md:h-9 rounded-full border border-input bg-background pr-9 pl-3 text-base md:text-sm"
                />
              </div>
            </div>
            <div className="flex gap-1.5 px-2.5 pb-2.5 overflow-x-auto md:flex-wrap">
              {(
                [
                  ["all", `הכל (${(convos.data ?? []).length})`],
                  ["waiting", `ממתינות לתשובה (${waitingCount})`],
                  ["bot", `הבוט ענה (${botCount})`],
                  ["failed", `נכשלו (${failedCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`h-8 md:h-7 px-3 rounded-full text-xs transition shrink-0 whitespace-nowrap ${
                    filter === key ? "bg-primary text-primary-foreground" : "bg-cream/60 hover:bg-cream text-primary"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {visibleConvos.map((c: any) => (
            <button
              key={c.phone}
              type="button"
              onClick={() => {
                setActivePhone(c.phone);
                setShowThread(true);
              }}
              className={`w-full min-w-0 text-right p-3.5 border-b border-primary/5 hover:bg-cream/40 transition ${
                activePhone === c.phone ? "bg-cream/60" : ""
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="text-sm font-medium break-words [overflow-wrap:anywhere]" dir="auto">
                  {c.contact_name || c.phone}
                </div>
                {labelForBusinessPhone(c.business_phone) && (
                  <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary">
                    {labelForBusinessPhone(c.business_phone)}
                  </span>
                )}
              </div>
              {/* the whole text, wrapped: nothing is cut off (owner, 2026-12-09) */}
              <div className="text-xs text-muted-foreground mt-0.5 whitespace-pre-line break-words [overflow-wrap:anywhere]" dir="auto">
                {previewOfMessage(c)}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px]">
                <span className="text-muted-foreground">
                  {new Date(c.created_at).toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit" })}{" "}
                  {new Date(c.created_at).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}
                </span>
                {c.direction === "in" && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900">ממתינה לתשובה</span>
                )}
                {c.direction === "out" && c.status === "failed" && (
                  <span className="px-1.5 py-0.5 rounded-full bg-red-100 text-red-800">לא נשלחה</span>
                )}
                {c.direction === "out" && c.status !== "failed" && (senderKind(c) === "bot" || senderKind(c) === "bot_handoff") && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary">
                    <Bot className="h-3 w-3" /> הבוט ענה
                  </span>
                )}
                {c.direction === "out" && c.status !== "failed" && senderKind(c) === "admin" && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                    <PenLine className="h-3 w-3" /> ענית
                  </span>
                )}
              </div>
            </button>
          ))}
          {convos.data && visibleConvos.length === 0 && convos.data.length > 0 && (
            <p className="text-sm text-muted-foreground p-4 text-center">{searchText.trim() ? "לא נמצאה שיחה שמתאימה לחיפוש." : "אין שיחות בסינון הזה."}</p>
          )}
          {convos.data?.length === 0 && (
            <p className="text-sm text-muted-foreground p-4 text-center">
              עדיין אין הודעות וואטסאפ.
            </p>
          )}
        </div>

        <div
          className={`min-h-0 flex-col relative ${showThread ? "flex" : "hidden md:flex"}`}
          onDragOver={(e) => {
            if (activePhone && !windowClosed && e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            setDragOver(false);
            if (!activePhone || windowClosed) return;
            const files = Array.from(e.dataTransfer.files ?? []);
            if (files.length) {
              e.preventDefault();
              sendFiles(files);
            }
          }}
        >
          {dragOver && (
            <div className="absolute inset-0 z-20 bg-primary/10 border-2 border-dashed border-primary/40 flex items-center justify-center text-primary font-medium pointer-events-none">
              שחררי כאן לשליחת הקובץ
            </div>
          )}
          {activePhone ? (
            <>
              <div className="p-3 md:p-4 border-b border-primary/5 font-medium flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowThread(false)}
                  className="md:hidden h-10 w-10 -mr-1 rounded-full hover:bg-cream/60 flex items-center justify-center text-primary shrink-0"
                  aria-label="חזרה לרשימת השיחות"
                >
                  <ArrowRight className="h-5 w-5" />
                </button>
                <span dir="auto" className="min-w-0 break-words [overflow-wrap:anywhere]">
                  {activeName}
                </span>
                {activeBusinessLabel && (
                  <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary">
                    {activeBusinessLabel}
                  </span>
                )}
              </div>
              {handoff.data?.handoffRequestedAt && (
                <div className="shrink-0 px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 text-sm">
                  <div className="flex items-center gap-2 text-amber-900">
                    <UserRound className="h-4 w-4 shrink-0" />
                    <span>הלקוחה ביקשה לדבר איתך — הבוט שותק בשיחה הזו עד שתלחצי "החזרת הבוט"</span>
                  </div>
                  <button
                    type="button"
                    onClick={resumeBot}
                    disabled={resuming}
                    className="shrink-0 self-start sm:self-auto h-9 md:h-8 px-4 md:px-3 rounded-full bg-amber-900 text-amber-50 text-xs font-medium disabled:opacity-50"
                  >
                    {resuming ? "מפעילה…" : "החזרת הבוט"}
                  </button>
                </div>
              )}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 md:p-4 space-y-2 md:max-h-[55vh]">
                {((thread.data ?? []) as unknown as Msg[]).map((m, i, arr) => {
                  const day = new Date(m.created_at).toLocaleDateString("he-IL", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  });
                  const prevDay =
                    i > 0
                      ? new Date(arr[i - 1].created_at).toLocaleDateString("he-IL", {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                        })
                      : null;
                  return (
                  <div key={m.id}>
                  {day !== prevDay && (
                    <div className="text-center my-2">
                      <span className="text-[11px] px-3 py-1 rounded-full bg-cream/70 text-muted-foreground">{day}</span>
                    </div>
                  )}
                  <div
                    className={`flex ${m.direction === "out" ? "justify-start" : "justify-end"}`}
                  >
                    <div
                      className={`min-w-0 max-w-[85%] md:max-w-[75%] break-words [overflow-wrap:anywhere] rounded-2xl px-3 py-2 text-sm ${
                        m.direction === "out"
                          ? `rounded-tl-sm ${senderKind(m) === "bot" || senderKind(m) === "bot_handoff" ? "bg-primary/80" : "bg-primary"} text-primary-foreground`
                          : "rounded-tr-sm bg-cream/60"
                      }`}
                    >
                      {m.media_url && m.media_type && (
                        <WhatsAppMedia
                          url={m.media_url}
                          type={m.media_type}
                          filename={m.media_filename ?? null}
                          mime={m.media_mime ?? null}
                        />
                      )}
                      {m.body && <div className="whitespace-pre-line" dir="auto">{m.body}</div>}
                      {m.status === "failed" && m.error && (
                        <div className="mt-1 text-[11px] text-destructive font-medium whitespace-pre-line">
                          לא נשלחה: {explainWhatsAppFailure(m.error)}
                        </div>
                      )}
                      <div
                        className={`flex items-center gap-1 mt-1 text-[10px] ${
                          m.direction === "out"
                            ? "text-primary-foreground/70"
                            : "text-muted-foreground"
                        }`}
                      >
                        {senderKind(m) === "bot" || senderKind(m) === "bot_handoff" ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-px rounded-full bg-white/20 text-primary-foreground">
                            <Bot className="h-3 w-3" /> {senderKind(m) === "bot_handoff" ? "בוט — העברה אלייך" : "בוט"}
                          </span>
                        ) : senderKind(m) === "admin" ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-px rounded-full bg-white/20 text-primary-foreground">
                            <PenLine className="h-3 w-3" /> מיכל
                          </span>
                        ) : null}
                        {new Date(m.created_at).toLocaleTimeString("he-IL", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {m.direction === "out" && <StatusIcon status={m.status} />}
                      </div>
                    </div>
                  </div>
                  </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>
              {windowClosed && (
                <div className="shrink-0 px-4 py-2.5 bg-amber-50 border-t border-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 text-sm">
                  <span className="text-amber-900">
                    עברו יותר מ-24 שעות מההודעה האחרונה של הלקוחה — וואטסאפ מאפשר רק תבנית מאושרת.
                  </span>
                  <button
                    type="button"
                    onClick={openTemplateForActive}
                    className="shrink-0 self-start sm:self-auto h-9 md:h-8 px-4 md:px-3 rounded-full bg-amber-900 text-amber-50 text-xs font-medium"
                  >
                    שליחת תבנית
                  </button>
                </div>
              )}
              <div className="shrink-0 px-3 pt-2 border-t border-primary/5 flex items-center gap-2 overflow-x-auto md:flex-wrap">
                <span className="shrink-0 text-[11px] text-muted-foreground">תבניות:</span>
                {MESSAGE_TEMPLATES.map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => setDraft(t.text)}
                    className="shrink-0 whitespace-nowrap h-8 md:h-7 px-3 rounded-full bg-cream/60 hover:bg-cream text-xs text-primary transition"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {recording && recordingSupport[recording] ? (
                <WhatsAppRecorder kind={recording} mime={recordingSupport[recording]!} onSend={sendRecording} onClose={() => setRecording(null)} />
              ) : (
              <div className="shrink-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-wrap md:flex-nowrap items-center gap-1.5 md:gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length) sendFiles(files);
                  }}
                />
                <input
                  ref={stickerInputRef}
                  type="file"
                  accept="image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) sendFiles([file], true);
                  }}
                />
                <div className="order-2 md:order-none flex w-full md:w-auto items-center gap-1 md:gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending || windowClosed}
                  className="h-10 w-10 rounded-full hover:bg-cream/60 flex items-center justify-center text-muted-foreground disabled:opacity-50 shrink-0"
                  title="שליחת קובץ — תמונה, סרטון, הקלטה, Word, Excel, PDF ועוד"
                  aria-label="שליחת קובץ"
                >
                  <Paperclip className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => stickerInputRef.current?.click()}
                  disabled={sending || windowClosed}
                  className="h-10 w-10 rounded-full hover:bg-cream/60 flex items-center justify-center text-muted-foreground disabled:opacity-50 shrink-0"
                  title="שליחת מדבקה (קובץ webp)"
                  aria-label="שליחת מדבקה"
                >
                  <Sticker className="h-5 w-5" />
                </button>
                <EmojiPicker onPick={insertEmoji} disabled={windowClosed} />
                {recordingSupport.audio && (
                  <button
                    type="button"
                    onClick={() => setRecording("audio")}
                    disabled={sending || windowClosed}
                    className="h-10 w-10 rounded-full hover:bg-cream/60 flex items-center justify-center text-muted-foreground disabled:opacity-50 shrink-0"
                    title="הקלטה קולית"
                    aria-label="הקלטה קולית"
                  >
                    <Mic className="h-5 w-5" />
                  </button>
                )}
                {recordingSupport.video && (
                  <button
                    type="button"
                    onClick={() => setRecording("video")}
                    disabled={sending || windowClosed}
                    className="h-10 w-10 rounded-full hover:bg-cream/60 flex items-center justify-center text-muted-foreground disabled:opacity-50 shrink-0"
                    title="צילום סרטון קצר"
                    aria-label="צילום סרטון קצר"
                  >
                    <VideoIcon className="h-5 w-5" />
                  </button>
                )}
                </div>
                <input
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendText();
                    }
                  }}
                  onPaste={(e) => {
                    const files = Array.from(e.clipboardData?.files ?? []);
                    if (files.length && !windowClosed) {
                      e.preventDefault();
                      sendFiles(files);
                    }
                  }}
                  placeholder={windowClosed ? "אי אפשר לכתוב חופשי — שלחי תבנית" : "הקלידי הודעה…"}
                  disabled={windowClosed}
                  className="order-1 md:order-none flex-1 min-w-0 h-11 md:h-10 rounded-full border border-input bg-background px-4 text-base md:text-sm disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={sendText}
                  disabled={sending || !draft.trim() || windowClosed}
                  aria-label="שליחה"
                  className="order-1 md:order-none h-11 w-11 md:h-10 md:w-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-50 shrink-0"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
              בחרי שיחה מהרשימה
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
