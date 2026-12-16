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
  ChevronDown,
  Mail,
  Sparkles,
  X,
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
  setWhatsAppContactName,
  lookupWhatsAppNameForPhone,
} from "@/lib/admin-whatsapp.functions";
import { businessPhoneName, orderBusinessPhones } from "@/lib/whatsapp-numbers";
import { CONVERSATION_KIND_LABELS, type ConversationKind } from "@/lib/whatsapp-conversation-kind";
import { explainWhatsAppFailure, hebrewSendError, incomingTypeLabel } from "@/lib/whatsapp-errors";
import { WHATSAPP_TEMPLATES, findWhatsAppTemplate, templateDefaultParams, templateNameParam } from "@/lib/whatsapp-templates";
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
import { WhatsAppEmailFileButton } from "@/components/WhatsAppEmailFileButton";
import { PriceListMailDialog } from "@/components/PriceListMailDialog";
import { WhatsAppQuickButtons } from "@/components/WhatsAppQuickButtons";
import { useSiteOptions } from "@/lib/use-site-options";
import { PRICE_LIST_LABELS, PRICE_LIST_TEMPLATE_IDS, buildWhatsAppReply, firstName } from "@/lib/price-list-templates";
import { getTopicPhotoUrls } from "@/lib/price-list-photos.functions";
import { PHOTO_TOPICS, type PhotoTopic } from "@/lib/price-list-photos";
import { canEmailFile } from "@/lib/whatsapp-email-file";
// This screen wears Michal's own brown / cream palette (same key names as the shared WhatsApp-green `WA` that /admin/mail-chat keeps).
import { WA_MICHAL as WA, NAME_COLORS_MICHAL as NAME_COLORS, AVATAR_BG_MICHAL as AVATAR_BG, WALLPAPER_IMAGE_MICHAL as WALLPAPER_IMAGE, hashIdx, initials } from "@/lib/chat-look";
import { WhatsAppRecorder, useRecordingSupport } from "@/components/WhatsAppRecorder";
import { previewOfMessage, senderKind } from "@/lib/whatsapp-inbox";
import { cleanName, formatPhoneLocal, searchHaystack, SOURCE_MANUAL, SOURCE_WHATSAPP } from "@/lib/whatsapp-names";
import type { RecordKind } from "@/lib/whatsapp-recording";

/** Small tag colours of the bot's classification of a conversation (סטודיו / צילום / אישי / לא ברור). */
const KIND_TAG_CLASS: Record<ConversationKind, string> = {
  studio: "bg-emerald-100 text-emerald-900",
  photo: "bg-pink-100 text-pink-900",
  personal: "bg-stone-200 text-stone-700",
  unclear: "bg-yellow-100 text-yellow-900",
};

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
  /** Saved text of an incoming file: a transcript of a voice note, a description of a photo / video / document. */
  media_summary?: string | null;
  /** "bot" / "bot_handoff" / "admin" for outgoing messages, empty for old rows and incoming ones. */
  sent_by?: string | null;
  status: string;
  error: string | null;
  created_at: string;
};

/**
 * Ready-made replies: the four price lists (outdoor, studio, newborn, newborn with a birth basket). One click drops the
 * designed text into the composer for a final edit before sending (owner 2026-12-14, replacing the two old chips "אישור
 * הזמנה" / "חזרה ללקוחה שהשאירה פרטים"). They are free messages: they work inside Meta's 24-hour window; outside it
 * Meta decides on send and the existing hint bar offers an approved template. The numbers come from the same constants
 * as the e-mail price cards (src/lib/price-list-templates.ts).
 */
/** WhatsApp ticks: single grey = sent, double grey = delivered, double blue = read, red alert = failed. */
function StatusIcon({ status }: { status: string }) {
  if (status === "failed") return <AlertCircle className="h-3.5 w-3.5" style={{ color: "#e53935" }} aria-label="לא נשלחה" />;
  if (status === "read") return <CheckCheck className="h-3.5 w-3.5" style={{ color: WA.tickRead }} aria-label="נקראה" />;
  if (status === "delivered") return <CheckCheck className="h-3.5 w-3.5" style={{ color: WA.muted }} aria-label="נמסרה" />;
  return <Check className="h-3.5 w-3.5" style={{ color: WA.muted }} aria-label="נשלחה" />;
}

const dayKey = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });

/** Time of the newest message in the conversation list: a clock today, "yesterday", the weekday this week, else the date. */
function listTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (dayKey(d) === dayKey(now)) return d.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86400000))) return "אתמול";
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString("he-IL", { weekday: "long", timeZone: "Asia/Jerusalem" });
  return d.toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Asia/Jerusalem" });
}

/** The day separator between messages ("היום", "אתמול", or the full date). */
function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (dayKey(d) === dayKey(now)) return "היום";
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86400000))) return "אתמול";
  return d.toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Jerusalem" });
}

const bubbleTime = (iso: string) => new Date(iso).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });

/** Round avatar with the initials of the name, in one of ten soft colours picked from the phone number. */
function Avatar({ name, seed, size = 44 }: { name: string; seed: string; size?: number }) {
  const i = hashIdx(seed, AVATAR_BG.length);
  return (
    <div
      className="shrink-0 rounded-full flex items-center justify-center font-semibold select-none"
      style={{ width: size, height: size, background: AVATAR_BG[i], color: NAME_COLORS[i], fontSize: size * 0.36 }}
      aria-hidden
    >
      {initials(name)}
    </div>
  );
}

/** Message text with web addresses turned into links (the text itself stays whole and wraps). */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline break-all" style={{ color: WA.link }} dir="ltr">
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function WhatsAppAdmin() {
  const qc = useQueryClient();
  const fetchConfig = useServerFn(getWhatsAppConfigStatus);
  const fetchConvos = useServerFn(listWhatsAppConversations);
  const fetchThread = useServerFn(listWhatsAppThread);
  const doSendText = useServerFn(sendWhatsAppMessageAdmin);
  const doSendMedia = useServerFn(sendWhatsAppMediaAdmin);
  const fetchTopicPhotos = useServerFn(getTopicPhotoUrls);
  const [sendingTopic, setSendingTopic] = useState<PhotoTopic | null>(null);
  /** Sends the photos of one topic (see /admin/email-photos) to the open conversation, one image after the other. */
  const sendTopicPhotos = async (topic: PhotoTopic) => {
    if (!activePhone || sendingTopic) return;
    setSendingTopic(topic);
    try {
      const { urls } = await fetchTopicPhotos({ data: { topic } });
      if (!urls.length) throw new Error("אין תמונות לנושא הזה");
      for (const mediaUrl of urls) await doSendMedia({ data: { phone: activePhone, mediaUrl, mediaType: "image" } });
      qc.invalidateQueries({ queryKey: ["whatsapp-thread", activePhone] });
      toast.success(`נשלחו ${urls.length} תמונות`);
    } catch (e: any) {
      toast.error(hebrewSendError(e));
    } finally {
      setSendingTopic(null);
    }
  };
  const fetchHandoff = useServerFn(getWhatsAppBotHandoff);
  const doResumeBot = useServerFn(resumeWhatsAppBot);
  const doSendTemplate = useServerFn(sendWhatsAppTemplateAdmin);
  const doSetName = useServerFn(setWhatsAppContactName);
  const doLookupName = useServerFn(lookupWhatsAppNameForPhone);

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
      toast.error(hebrewSendError(e, "הפעלה מחדש נכשלה"));
    } finally {
      setResuming(false);
    }
  };

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // "New conversation" via an approved template — the only legal way to
  // message a number that hasn't written in within WhatsApp's 24h window.
  const [newConvoOpen, setNewConvoOpen] = useState(false);
  const [priceMailOpen, setPriceMailOpen] = useState(false);
  // "כפתורים מוכנים": one-tap price-list pictures, photos, videos, links and texts (switch in /admin/options, on by default)
  const [quickOpen, setQuickOpen] = useState(false);
  const quickButtonsOn = useSiteOptions().on("whatsapp_quick_buttons");
  const [newPhone, setNewPhone] = useState("");
  const [newTemplateId, setNewTemplateId] = useState(WHATSAPP_TEMPLATES[0]?.id ?? "");
  const [newParams, setNewParams] = useState<Record<string, string>>(() => templateDefaultParams(WHATSAPP_TEMPLATES[0]?.id ?? ""));
  const [sendingTemplate, setSendingTemplate] = useState(false);
  const newTemplate = findWhatsAppTemplate(newTemplateId);
  // The name field of the template is pre-filled with the name known for the typed number (typed by hand, WhatsApp name or a
  // saved record). Once she edits the field herself it is never overwritten; no error is shown when nothing is found.
  const nameTouched = useRef(false);
  const [newKnownName, setNewKnownName] = useState("");
  useEffect(() => {
    if (newConvoOpen) nameTouched.current = false;
  }, [newConvoOpen]);
  useEffect(() => {
    if (!newConvoOpen) return;
    if (newPhone.replace(/\D/g, "").length < 9) {
      setNewKnownName("");
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const r = await doLookupName({ data: { phone: newPhone.trim() } });
        if (cancelled) return;
        const known = r?.name ?? "";
        setNewKnownName(known);
        if (!nameTouched.current) {
          const value = templateNameParam(newTemplateId, known) ?? templateDefaultParams(newTemplateId).name;
          if (value) setNewParams((prev) => ({ ...prev, name: value }));
        }
      } catch {
        /* quiet: the default name stays */
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newPhone, newConvoOpen, newTemplateId]);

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
      setNewKnownName("");
      setNewParams(templateDefaultParams(newTemplateId));
      qc.invalidateQueries({ queryKey: ["whatsapp-conversations"] });
      setActivePhone(phone);
      setShowThread(true);
    } catch (e: any) {
      toast.error(hebrewSendError(e, "השליחה נכשלה"));
    } finally {
      setSendingTemplate(false);
    }
  };

  // The message box follows the newest message only while she is at (or near) the bottom: reading older messages is never
  // interrupted by the 10-second refresh, and the round arrow brings her back down.
  const stickToBottom = useRef(true);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  useEffect(() => {
    stickToBottom.current = true;
    setAwayFromBottom(false);
  }, [activePhone]);
  const messageCount = thread.data?.length ?? 0;
  useEffect(() => {
    // block: "nearest" scrolls only the message box, not the whole page.
    if (stickToBottom.current) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messageCount, activePhone, showThread]);

  // Phone: the device "back" button closes the open conversation and returns to the list (like WhatsApp) instead of leaving the page.
  useEffect(() => {
    if (!showThread || typeof window === "undefined" || window.matchMedia("(min-width: 768px)").matches) return;
    window.history.pushState({ waChat: true }, "");
    const onPop = () => setShowThread(false);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [showThread]);

  function closeThread() {
    if (typeof window !== "undefined" && window.history.state?.waChat) window.history.back();
    else setShowThread(false);
  }

  const refreshAfterSend = () => {
    stickToBottom.current = true;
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
      toast.error(hebrewSendError(e, "השליחה נכשלה"));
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
      toast.error(hebrewSendError(e, "שליחת ההקלטה נכשלה"));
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
      toast.error(hebrewSendError(e, "שליחת הקובץ נכשלה"));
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
  // Which of the business's own numbers to show (digits), null = all. Offered only when more than one number has been used,
  // always in the order 053 first.
  const [numberFilter, setNumberFilter] = useState<string | null>(null);
  const usedNumbers = useMemo(
    () => orderBusinessPhones(((convos.data ?? []) as any[]).map((r) => r.business_phone as string | null)),
    [convos.data],
  );
  const sameNumber = (a?: string | null, b?: string | null) =>
    !!a && !!b && a.replace(/\D/g, "").slice(-9) === b.replace(/\D/g, "").slice(-9);
  const numberCount = (n: string | null) =>
    ((convos.data ?? []) as any[]).filter((r) => (n ? sameNumber(r.business_phone, n) : true)).length;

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
    return { count: rows.length, reason: hebrewSendError(explainWhatsAppFailure(rows[0].error), "ההודעה לא נשלחה") };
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
    if (numberFilter) rows = rows.filter((r) => sameNumber(r.business_phone, numberFilter));
    if (filter === "waiting") rows = rows.filter((r) => r.direction === "in");
    else if (filter === "bot") rows = rows.filter((r) => senderKind(r) === "bot" || senderKind(r) === "bot_handoff");
    else if (filter === "failed") rows = rows.filter((r) => r.direction === "out" && r.status === "failed");
    const q = searchText.trim().toLowerCase();
    if (q) {
      // name (WhatsApp name or the one saved in the studio's records) + the number in every form people type it
      rows = rows.filter((r) =>
        `${searchHaystack(r.display_name || cleanName(r.contact_name), r.phone)} ${r.body ?? ""} ${r.media_filename ?? ""} ${r.media_summary ?? ""}`
          .toLowerCase()
          .includes(q),
      );
    }
    return rows;
  }, [convos.data, filter, searchText, numberFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * A tiny HINT above the message box, never a block: WhatsApp allows free-form messages within 24h of the customer's last message, but this site may simply not have her newest message (a reply can reach another project's webhook), so Meta decides on send and a refusal is explained in Hebrew.
   * Shown only when it is precise and useful: the customer's last message is over 24h old (or she never wrote) AND nothing has gone through since. Once the newest message of the thread is one we sent that was not refused (a reply, a template, the bot) the conversation is alive and the hint disappears.
   * "stale" = she wrote, but over 24h ago; "never" = she has not written in this conversation.
   */
  const windowHint = useMemo<"stale" | "never" | null>(() => {
    if (!activePhone || thread.data === undefined) return null;
    const msgs = (thread.data ?? []) as unknown as Msg[];
    const newest = msgs[msgs.length - 1];
    if (newest && newest.direction === "out" && newest.status !== "failed") return null;
    const incoming = msgs.filter((m) => m.direction === "in");
    if (!incoming.length) return "never";
    const last = new Date(incoming[incoming.length - 1].created_at).getTime();
    return Date.now() - last > 24 * 3600 * 1000 ? "stale" : null;
  }, [thread.data, activePhone]);

  const openTemplateForActive = () => {
    if (activePhone) setNewPhone(activePhone);
    // the name of this conversation fills the template's name field (still editable)
    setNewKnownName(activeRealName);
    setNewParams(templateDefaultParams(newTemplateId, activeRealName));
    setNewConvoOpen(true);
  };

  // The person's name when known (WhatsApp name or a saved customer record), else the number in local format.
  const activeRealName = useMemo(() => {
    const row = (convos.data ?? []).find((c: any) => c.phone === activePhone) as any;
    return (row?.display_name as string | null) || cleanName(row?.contact_name) || "";
  }, [convos.data, activePhone]);
  const activeName = activeRealName || formatPhoneLocal(activePhone) || activePhone || "";
  // Where the shown name came from ("שם ידני", "שם בוואטסאפ", "הזמנת ניו-בורן" ...): a small grey tag in the header.
  const activeNameSource = useMemo(() => {
    const row = (convos.data ?? []).find((c: any) => c.phone === activePhone) as any;
    const fromServer = (row?.display_name_source as string | null) || "";
    if (fromServer) return fromServer;
    return cleanName(row?.contact_name) ? SOURCE_WHATSAPP : "";
  }, [convos.data, activePhone]);

  // Naming a conversation by hand (the numbers the site wrote to first have no name anywhere).
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  useEffect(() => {
    setEditingName(false);
  }, [activePhone]);
  const startEditName = () => {
    setNameDraft(activeRealName);
    setEditingName(true);
  };
  const saveName = async (clear = false) => {
    if (!activePhone) return;
    setSavingName(true);
    try {
      await doSetName({ data: { phone: activePhone, name: clear ? "" : nameDraft.trim() } });
      toast.success(clear ? "השם הידני נמחק" : "השם נשמר");
      setEditingName(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["whatsapp-conversations"] }),
        qc.invalidateQueries({ queryKey: ["whatsapp-inbox-summary"] }),
        qc.invalidateQueries({ queryKey: ["mail-wa-convs"] }),
      ]);
    } catch (e: any) {
      toast.error(hebrewSendError(e, "שמירת השם נכשלה"));
    } finally {
      setSavingName(false);
    }
  };

  const activeBusinessLabel = useMemo(() => {
    const row = (convos.data ?? []).find((c: any) => c.phone === activePhone) as any;
    return businessPhoneName(row?.business_phone);
  }, [convos.data, activePhone]);

  return (
    // Full-screen chat app, same look as /admin/mail-chat: WhatsApp green band on a computer, a green app bar on a phone.
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex flex-col md:gap-3 md:p-3 md:bg-[linear-gradient(#4a2f26_0,#4a2f26_110px,#e9e1d4_110px)] max-md:bg-white max-md:pt-[env(safe-area-inset-top)]"
    >
      {/* On a phone the page title hides (the list has its own back arrow), so the lists and chats get the whole screen. */}
      <div className="hidden md:flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 md:gap-3 min-w-0">
          <a href="/admin" aria-label="חזרה לניהול" title="חזרה לניהול" className="h-10 w-10 shrink-0 rounded-full flex items-center justify-center text-white hover:bg-white/15">
            <ArrowRight className="h-5 w-5" />
          </a>
          <div className="h-10 w-10 shrink-0 rounded-full flex items-center justify-center bg-white" style={{ color: WA.accent }}>
            <MessageSquare className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-xl md:text-2xl text-white truncate">וואטסאפ</h2>
            <p className="hidden sm:block text-sm text-white/85">קבלה ושליחה של הודעות, תמונות וסרטונים — ישירות מכאן, בלי טלפון חכם</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
          <Button
            aria-label="שיחה חדשה"
            className="rounded-full gap-2 px-3 md:px-4 bg-white hover:bg-white/90 shadow-sm"
            style={{ color: WA.accentDark }}
            onClick={() => setNewConvoOpen(true)}
          >
            <MessageSquarePlus className="h-4 w-4" /> <span className="hidden sm:inline">שיחה חדשה</span>
          </Button>
        </div>
      </div>

      <PriceListMailDialog open={priceMailOpen} onOpenChange={setPriceMailOpen} defaultName={firstName(activeRealName)} />
      {quickButtonsOn && (
        <WhatsAppQuickButtons open={quickOpen} onOpenChange={setQuickOpen} phone={activePhone} customerName={activeName} onSent={refreshAfterSend} />
      )}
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
                  nameTouched.current = false;
                  setNewParams(templateDefaultParams(v, newKnownName));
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
                  onChange={(e) => {
                    if (p.key === "name") nameTouched.current = true;
                    setNewParams((prev) => ({ ...prev, [p.key]: e.target.value }));
                  }}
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
        <div className="bg-amber-50 border border-amber-200 md:rounded-2xl p-4 text-sm text-amber-900 space-y-1 shrink-0">
          <p className="font-semibold">וואטסאפ עדיין לא מחובר</p>
          <p>
            כדי להפעיל, חברי את חשבון הוואטסאפ ביזנס דרך הגדרות הפרויקט ← Connectors ← WhatsApp
            Business. אחרי החיבור, שליחה וקבלה של הודעות עובדות ישירות מכאן — בלי הגדרות נוספות.
          </p>
        </div>
      )}

      {config.data?.configured && sendProblem && (
        <div className="bg-red-50 border border-red-200 md:rounded-2xl px-3 py-2 md:px-4 md:py-3 text-xs md:text-sm text-red-900 space-y-0.5 shrink-0">
          <p className="font-semibold">⚠️ שליחת הודעות לא עובדת כרגע</p>
          <p>{sendProblem.reason}</p>
          <p className="text-[11px] md:text-xs text-red-800/80">
            {sendProblem.count} שיחות עם הודעה אחרונה שנכשלה. קבלת הודעות מלקוחות ממשיכה לעבוד.
          </p>
        </div>
      )}

      <div
        className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[400px_minmax(0,1fr)] overflow-hidden flex-1 min-h-0 min-w-0 w-full md:rounded-lg md:shadow-[0_6px_18px_rgba(11,20,26,0.18)]"
        style={{ background: "#fff" }}
      >
        {/* ── conversation list ── */}
        <aside className={`relative min-h-0 min-w-0 flex-col border-l ${showThread ? "hidden md:flex" : "flex"}`} style={{ borderColor: WA.line }}>
          <div className="shrink-0 px-3 pt-2 md:pt-3 pb-2 space-y-2 bg-white">
            <div className="flex items-center gap-1.5">
              <a href="/admin" aria-label="חזרה לניהול" title="חזרה לניהול" className="md:hidden h-9 w-9 shrink-0 rounded-full flex items-center justify-center" style={{ background: WA.panel, color: WA.accentDark }}>
                <ArrowRight className="h-4 w-4" />
              </a>
              <div className="relative flex-1 min-w-0">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: WA.muted }} />
                <input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="חיפוש שם, מספר או הודעה"
                  className="w-full h-10 rounded-lg pr-9 pl-8 text-base md:text-sm outline-none"
                  style={{ background: WA.panel, color: WA.ink }}
                />
                {searchText && (
                  <button type="button" aria-label="ניקוי חיפוש" onClick={() => setSearchText("")} className="absolute left-2 top-1/2 -translate-y-1/2 p-1">
                    <X className="h-4 w-4" style={{ color: WA.muted }} />
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="שיחה חדשה"
                title="שיחה חדשה"
                onClick={() => setNewConvoOpen(true)}
                className="md:hidden h-9 w-9 shrink-0 rounded-full flex items-center justify-center"
                style={{ background: WA.panel, color: WA.accentDark }}
              >
                <MessageSquarePlus className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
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
                  className="shrink-0 h-8 px-3 rounded-full text-xs font-medium transition whitespace-nowrap"
                  style={filter === key ? { background: WA.tint, color: WA.accentDark } : { background: WA.panel, color: WA.muted }}
                >
                  {label}
                </button>
              ))}
            </div>
            {usedNumbers.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5" aria-label="סינון לפי מספר עסקי">
                {[null, ...usedNumbers].map((n) => (
                  <button
                    key={n ?? "all"}
                    type="button"
                    onClick={() => setNumberFilter(n)}
                    className="shrink-0 h-7 px-2.5 rounded-full text-[11px] transition whitespace-nowrap border"
                    style={
                      numberFilter === n
                        ? { background: WA.accent, color: "#fff", borderColor: WA.accent }
                        : { background: "#fff", color: WA.muted, borderColor: WA.line }
                    }
                  >
                    {n ? businessPhoneName(n) : "כל המספרים"} ({numberCount(n)})
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            {convos.isLoading && (
              <div className="flex justify-center py-10">
                <Loader2 className="h-6 w-6 animate-spin" style={{ color: WA.muted }} />
              </div>
            )}
            {visibleConvos.map((c: any) => {
              const waiting = c.direction === "in";
              const kind = senderKind(c);
              const realName: string = c.display_name || cleanName(c.contact_name);
              const name = realName || formatPhoneLocal(c.phone) || c.phone;
              return (
                <button
                  key={c.phone}
                  type="button"
                  onClick={() => {
                    setActivePhone(c.phone);
                    setShowThread(true);
                  }}
                  className="w-full min-w-0 text-right flex items-start gap-3 px-3 py-2.5 transition hover:bg-[#f6f0e6]"
                  style={activePhone === c.phone ? { background: WA.panel } : undefined}
                >
                  <Avatar name={name} seed={c.phone} />
                  <div className="min-w-0 flex-1 border-b py-1" style={{ borderColor: WA.panel }}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 text-[15px] break-words [overflow-wrap:anywhere]" dir="auto" style={{ color: WA.ink, fontWeight: waiting ? 700 : 500 }}>
                        {name}
                        {realName && (
                          <span dir="ltr" className="mx-1.5 inline-block whitespace-nowrap text-[11px] font-normal" style={{ color: WA.muted }}>
                            {formatPhoneLocal(c.phone)}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[11px] pt-0.5" style={{ color: waiting ? WA.unread : WA.muted, fontWeight: waiting ? 600 : 400 }}>
                        {listTime(c.created_at)}
                      </span>
                    </div>
                    {/* the whole text, wrapped: nothing is cut off (owner, 2026-12-09) */}
                    <div className="text-[13px] mt-0.5 whitespace-pre-line break-words [overflow-wrap:anywhere]" dir="auto" style={{ color: WA.muted }}>
                      {previewOfMessage(c)}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                      {businessPhoneName(c.business_phone) && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-full" style={{ background: WA.panel, color: WA.accentDark }}>
                          {businessPhoneName(c.business_phone)}
                        </span>
                      )}
                      {c.conversation_kind && CONVERSATION_KIND_LABELS[c.conversation_kind as ConversationKind] && (
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded-full ${KIND_TAG_CLASS[c.conversation_kind as ConversationKind] ?? ""}`}
                          title="הסיווג של הבוט לשיחה הזו"
                        >
                          {CONVERSATION_KIND_LABELS[c.conversation_kind as ConversationKind]}
                        </span>
                      )}
                      {waiting && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                          <span className="h-2 w-2 rounded-full" style={{ background: WA.unread }} aria-hidden />
                          ממתינה לתשובה
                        </span>
                      )}
                      {c.direction === "out" && c.status === "failed" && (
                        <span className="px-1.5 py-0.5 rounded-full bg-red-100 text-red-800">לא נשלחה</span>
                      )}
                      {c.direction === "out" && c.status !== "failed" && (kind === "bot" || kind === "bot_handoff") && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full" style={{ background: WA.bubbleBot, color: "#9c4a3a" }}>
                          <Bot className="h-3 w-3" /> הבוט ענה
                        </span>
                      )}
                      {c.direction === "out" && c.status !== "failed" && kind === "admin" && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full" style={{ background: WA.tint, color: WA.accentDark }}>
                          <PenLine className="h-3 w-3" /> ענית
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
            {convos.data && visibleConvos.length === 0 && convos.data.length > 0 && (
              <p className="text-sm p-6 text-center" style={{ color: WA.muted }}>
                {searchText.trim() ? "לא נמצאה שיחה שמתאימה לחיפוש." : "אין שיחות בסינון הזה."}
              </p>
            )}
            {convos.data?.length === 0 && (
              <p className="text-sm p-6 text-center" style={{ color: WA.muted }}>
                עדיין אין הודעות וואטסאפ.
              </p>
            )}
          </div>

          <div className="shrink-0 px-3 py-2 text-[11px] flex items-center justify-between gap-2 border-t" style={{ borderColor: WA.line, color: WA.muted }}>
            {config.data?.configured && !sendProblem ? (
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: WA.unread }} aria-hidden />
                אין כשלונות שליחה ב-3 הימים האחרונים
              </span>
            ) : (
              <span />
            )}
          </div>
        </aside>

        {/* ── conversation ── */}
        <section
          className={`min-h-0 min-w-0 flex-col relative ${showThread ? "flex" : "hidden md:flex"}`}
          onDragOver={(e) => {
            if (activePhone && e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            setDragOver(false);
            if (!activePhone) return;
            const files = Array.from(e.dataTransfer.files ?? []);
            if (files.length) {
              e.preventDefault();
              sendFiles(files);
            }
          }}
        >
          {dragOver && (
            <div className="absolute inset-0 z-20 bg-[#7a5a44]/10 border-2 border-dashed border-[#7a5a44]/50 flex items-center justify-center font-medium pointer-events-none" style={{ color: WA.accentDark }}>
              שחררי כאן לשליחת הקובץ
            </div>
          )}
          {!activePhone ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 p-8" style={{ background: WA.hover, color: WA.muted }}>
              <div className="h-20 w-20 rounded-full flex items-center justify-center" style={{ background: WA.tintSoft }}>
                <MessageSquare className="h-9 w-9" style={{ color: WA.accent }} />
              </div>
              <div className="text-xl font-light" style={{ color: WA.ink }}>
                וואטסאפ של הסטודיו
              </div>
              <p className="text-sm max-w-sm leading-relaxed">בחרי שיחה מהרשימה כדי לראות את ההתכתבות ולענות — טקסט, תמונות, סרטונים והקלטות.</p>
            </div>
          ) : (
            <>
              <header
                className="relative shrink-0 min-h-14 md:min-h-[60px] py-1 px-1.5 md:px-3 flex items-center gap-1 md:gap-2 border-b max-md:text-white max-md:border-0"
                style={{ background: WA.panel, borderColor: WA.line }}
              >
                <span aria-hidden className="md:hidden absolute inset-0 -z-0" style={{ background: WA.accentDark }} />
                <button
                  type="button"
                  aria-label="חזרה לרשימת השיחות"
                  onClick={closeThread}
                  className="relative md:hidden h-10 w-10 shrink-0 rounded-full flex items-center justify-center active:bg-white/15"
                >
                  <ArrowRight className="h-5 w-5 text-white" />
                </button>
                <div className="relative min-w-0 flex-1 flex items-center gap-2.5 md:gap-3">
                  <Avatar name={activeName} seed={activePhone} size={40} />
                  <div className="min-w-0 flex-1">
                    {editingName ? (
                      <form
                        className="space-y-1.5 py-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!savingName) void saveName();
                        }}
                      >
                        <input
                          autoFocus
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setEditingName(false);
                          }}
                          maxLength={60}
                          dir="auto"
                          placeholder="שם הלקוחה"
                          aria-label="שם הלקוחה"
                          className="w-full h-10 rounded-lg border border-[#e6dccd] bg-white px-3 text-base text-[#3e3029] outline-none focus:ring-2 focus:ring-[#a18266]/40"
                        />
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <button
                            type="submit"
                            disabled={savingName || !nameDraft.trim()}
                            className="h-8 px-3 rounded-full bg-[#4a2f26] text-white disabled:opacity-50 max-md:bg-white max-md:text-[#4a2f26]"
                          >
                            {savingName ? "שומרת…" : "שמירה"}
                          </button>
                          {activeNameSource === SOURCE_MANUAL && (
                            <button
                              type="button"
                              disabled={savingName}
                              onClick={() => void saveName(true)}
                              className="h-8 px-3 rounded-full border border-current/40 disabled:opacity-50 max-md:text-white md:text-[#7a3b2e]"
                            >
                              ניקוי שם
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={savingName}
                            onClick={() => setEditingName(false)}
                            className="h-8 px-3 rounded-full max-md:text-white/90 md:text-[#7a6b60] disabled:opacity-50"
                          >
                            ביטול
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="font-semibold text-[15px] flex flex-wrap items-center gap-x-1.5 md:text-[#3e3029]">
                          <button
                            type="button"
                            onClick={startEditName}
                            title="לחיצה לעריכת השם"
                            className="min-w-0 text-start break-words [overflow-wrap:anywhere] hover:underline underline-offset-2"
                          >
                            <span dir="auto">{activeName}</span>
                          </button>
                          {activeBusinessLabel && (
                            <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full font-normal bg-white/20 md:bg-[#f3ebdd] md:text-[#4a2f26]">
                              {activeBusinessLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs max-md:text-white/80 md:text-[#7a6b60]">
                          {activeRealName ? (
                            <>
                              <button type="button" onClick={startEditName} dir="ltr" title="לחיצה לעריכת השם" className="hover:underline underline-offset-2">
                                {formatPhoneLocal(activePhone)}
                              </button>
                              {activeNameSource && (
                                <span
                                  title="מאיפה הגיע השם"
                                  className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-full max-md:bg-white/20 max-md:text-white/90 md:bg-[#ebe8e3] md:text-[#6b6b6b]"
                                >
                                  {activeNameSource}
                                </span>
                              )}
                            </>
                          ) : (
                            <button type="button" onClick={startEditName} className="underline underline-offset-2 hover:opacity-80">
                              הוספת שם
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </header>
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

              <div
                className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2 md:px-[6%] py-3"
                style={{ background: WA.wallpaper, backgroundImage: WALLPAPER_IMAGE, backgroundSize: "160px 160px" }}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
                  stickToBottom.current = distance < 160;
                  const away = distance > 320;
                  if (away !== awayFromBottom) setAwayFromBottom(away);
                }}
              >
                {thread.isLoading && (
                  <div className="flex justify-center py-10">
                    <Loader2 className="h-6 w-6 animate-spin" style={{ color: WA.muted }} />
                  </div>
                )}
                {thread.data && (thread.data as unknown[]).length === 0 && (
                  <p className="text-center text-sm py-8" style={{ color: WA.muted }}>
                    אין הודעות בשיחה הזו עדיין.
                  </p>
                )}
                {((thread.data ?? []) as unknown as Msg[]).map((m, i, arr) => {
                  const prev = arr[i - 1];
                  const out = m.direction === "out";
                  const kind = senderKind(m);
                  const isBot = kind === "bot" || kind === "bot_handoff";
                  const newDay = !prev || dayLabel(prev.created_at) !== dayLabel(m.created_at);
                  // A new "run" (the little tail on the bubble) starts after a day change or when the writer changes: customer, bot, Michal.
                  const firstOfRun = newDay || !prev || prev.direction !== m.direction || senderKind(prev) !== kind;
                  const bg = out ? (isBot ? WA.bubbleBot : WA.bubbleOut) : WA.bubbleIn;
                  return (
                    <div key={m.id}>
                      {newDay && (
                        <div className="flex justify-center my-3">
                          <span className="text-[12px] px-3 py-1 rounded-lg shadow-sm bg-white" style={{ color: WA.muted }}>
                            {dayLabel(m.created_at)}
                          </span>
                        </div>
                      )}
                      <div className={`flex ${out ? "justify-start" : "justify-end"} ${firstOfRun ? "mt-2" : "mt-0.5"}`}>
                        <div
                          className="relative min-w-0 max-w-[85%] md:max-w-[70%] rounded-lg px-2.5 pt-1.5 pb-1 shadow-[0_1px_0.5px_rgba(11,20,26,.13)] break-words [overflow-wrap:anywhere]"
                          style={{
                            background: bg,
                            color: WA.ink,
                            borderTopRightRadius: firstOfRun && out ? 0 : undefined,
                            borderTopLeftRadius: firstOfRun && !out ? 0 : undefined,
                            outline: m.status === "failed" ? "1px solid #f3b3ad" : undefined,
                          }}
                        >
                          {firstOfRun && (
                            <span
                              aria-hidden
                              className="absolute top-0 w-2 h-3"
                              style={
                                out
                                  ? { right: -8, background: bg, clipPath: "polygon(0 0, 100% 0, 0 100%)" }
                                  : { left: -8, background: bg, clipPath: "polygon(0 0, 100% 0, 100% 100%)" }
                              }
                            />
                          )}
                          {m.media_url && m.media_type && (
                            <WhatsAppMedia url={m.media_url} type={m.media_type} filename={m.media_filename ?? null} mime={m.media_mime ?? null} />
                          )}
                          {canEmailFile(m.media_type, m.media_mime, m.media_url) && <WhatsAppEmailFileButton messageId={m.id} />}
                          {m.media_summary && (
                            <div
                              className="mt-1 mb-0.5 rounded-md px-2 py-1.5 text-[13px] leading-[1.4] whitespace-pre-wrap"
                              style={{ background: "rgba(0,0,0,.05)", color: WA.muted }}
                              dir="auto"
                            >
                              <span className="font-semibold">{m.media_type === "audio" ? "תמלול: " : "תיאור: "}</span>
                              {m.media_summary}
                            </div>
                          )}
                          {m.body && (
                            <div className="text-[14.2px] leading-[1.45] whitespace-pre-wrap" dir="auto">
                              <Linkified text={m.body} />
                            </div>
                          )}
                          {m.status === "failed" && m.error && (
                            <div className="text-[11px] mt-1 rounded px-1.5 py-1 whitespace-pre-line" style={{ background: "#fdecea", color: "#b3261e" }}>
                              ⚠️ לא נשלחה: {hebrewSendError(explainWhatsAppFailure(m.error), "ההודעה לא נשלחה")}
                            </div>
                          )}
                          <div className="flex items-center justify-end gap-1 mt-0.5 text-[11px] leading-none" style={{ color: WA.muted }}>
                            {isBot ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-px rounded-full mr-auto" style={{ background: "rgba(156,74,58,.12)", color: "#9c4a3a" }}>
                                <Bot className="h-3 w-3" /> {kind === "bot_handoff" ? "בוט — העברה אלייך" : "בוט"}
                              </span>
                            ) : kind === "admin" ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-px rounded-full mr-auto" style={{ background: "rgba(74,47,38,.10)", color: WA.accentDark }}>
                                <PenLine className="h-3 w-3" /> מיכל
                              </span>
                            ) : null}
                            {bubbleTime(m.created_at)}
                            {out && <StatusIcon status={m.status} />}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
                {awayFromBottom && (
                  <div className="sticky bottom-1 flex justify-start pointer-events-none">
                    <button
                      type="button"
                      aria-label="חזרה להודעה האחרונה"
                      onClick={() => {
                        stickToBottom.current = true;
                        bottomRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
                      }}
                      className="pointer-events-auto h-10 w-10 rounded-full bg-white shadow-md flex items-center justify-center"
                      style={{ color: WA.muted }}
                    >
                      <ChevronDown className="h-6 w-6" />
                    </button>
                  </div>
                )}
              </div>

              {windowHint && (
                <div className="shrink-0 px-3 py-1 border-t border-amber-100 bg-amber-50/70 flex items-center gap-1.5 text-[11px] leading-tight text-amber-900">
                  <span>{windowHint === "stale" ? "עברו מעל 24 שעות מהודעתה האחרונה" : "הלקוחה עוד לא כתבה כאן"}</span>
                  <span aria-hidden>·</span>
                  <button type="button" onClick={openTemplateForActive} className="underline underline-offset-2 font-medium hover:opacity-80">
                    שליחת תבנית
                  </button>
                </div>
              )}

              <footer className="shrink-0 border-t" style={{ background: WA.panel, borderColor: WA.line }}>
                <div className="px-3 pt-2 flex items-center gap-2 overflow-x-auto">
                  {quickButtonsOn && (
                    <button
                      type="button"
                      onClick={() => setQuickOpen(true)}
                      disabled={!activePhone}
                      className="shrink-0 whitespace-nowrap h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition hover:brightness-110 disabled:opacity-50"
                      style={{ color: "#fff", background: WA.accent }}
                      title="מחירון כתמונה, תמונות, סרטונים וקישורים — שליחה בלחיצה אחת"
                    >
                      <Sparkles className="h-4 w-4" /> כפתורים מוכנים
                    </button>
                  )}
                  <span className="shrink-0 text-[11px]" style={{ color: WA.muted }}>
                    מחירונים:
                  </span>
                  {PRICE_LIST_TEMPLATE_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setDraft(buildWhatsAppReply(id))}
                      className="shrink-0 whitespace-nowrap h-8 px-3 rounded-full bg-white text-xs font-medium transition hover:brightness-95"
                      style={{ color: WA.accentDark }}
                    >
                      {PRICE_LIST_LABELS[id]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPriceMailOpen(true)}
                    className="shrink-0 whitespace-nowrap h-8 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1 transition hover:brightness-95"
                    style={{ color: "#fff", background: WA.accentDark }}
                    title="שליחת מחירון במייל — מקלידים רק כתובת"
                  >
                    <Mail className="h-3.5 w-3.5" /> מחירון במייל
                  </button>
                </div>
                <div className="px-3 pt-1.5 flex items-center gap-2 overflow-x-auto">
                  <span className="shrink-0 text-[11px]" style={{ color: WA.muted }}>
                    תמונות:
                  </span>
                  {PHOTO_TOPICS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      disabled={!activePhone || !!sendingTopic}
                      onClick={() => sendTopicPhotos(t.id)}
                      className="shrink-0 whitespace-nowrap h-8 px-3 rounded-full bg-white text-xs font-medium transition hover:brightness-95 disabled:opacity-50"
                      style={{ color: WA.accentDark }}
                      title={`שליחת התמונות של ״${t.label}״ כתמונות בשיחה הפתוחה (התמונות נקבעות ב״תמונות למחירונים״)`}
                    >
                      {sendingTopic === t.id ? "שולחת…" : t.label}
                    </button>
                  ))}
                </div>
                {recording && recordingSupport[recording] ? (
                  <WhatsAppRecorder kind={recording} mime={recordingSupport[recording]!} onSend={sendRecording} onClose={() => setRecording(null)} />
                ) : (
                  <>
                    <div className="flex flex-wrap md:flex-nowrap items-end gap-1.5 md:gap-2 p-2.5 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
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
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) sendFiles([file], true);
                        }}
                      />
                      <div className="order-2 md:order-none flex w-full md:w-auto items-center gap-0.5 md:gap-1">
                        <EmojiPicker
                          onPick={insertEmoji}
                          className="h-11 w-10 shrink-0 rounded-full flex items-center justify-center hover:bg-black/5 disabled:opacity-50 text-[#7a6b60]"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={sending}
                          className="h-11 w-10 md:w-auto md:px-2.5 md:gap-1 shrink-0 rounded-full flex items-center justify-center hover:bg-black/5 disabled:opacity-50"
                          style={{ color: WA.muted }}
                          title="שליחת קובץ — תמונה, סרטון, הקלטה, Word, Excel, PDF ועוד"
                          aria-label="שליחת קובץ"
                        >
                          <Paperclip className="h-5 w-5" />
                          <span className="hidden md:inline text-xs">קובץ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => stickerInputRef.current?.click()}
                          disabled={sending}
                          className="h-11 w-10 md:w-auto md:px-2.5 md:gap-1 shrink-0 rounded-full flex items-center justify-center hover:bg-black/5 disabled:opacity-50"
                          style={{ color: WA.muted }}
                          title="שליחת מדבקה — רק קובץ webp. לתמונה רגילה השתמשי בסיכה 📎"
                          aria-label="שליחת מדבקה"
                        >
                          <Sticker className="h-5 w-5" />
                          <span className="hidden md:inline text-xs">מדבקה</span>
                        </button>
                        {recordingSupport.audio && (
                          <button
                            type="button"
                            onClick={() => setRecording("audio")}
                            disabled={sending}
                            className="h-11 w-10 shrink-0 rounded-full flex items-center justify-center hover:bg-black/5 disabled:opacity-50"
                            style={{ color: WA.muted }}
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
                            disabled={sending}
                            className="h-11 w-10 shrink-0 rounded-full flex items-center justify-center hover:bg-black/5 disabled:opacity-50"
                            style={{ color: WA.muted }}
                            title="צילום סרטון קצר"
                            aria-label="צילום סרטון קצר"
                          >
                            <VideoIcon className="h-5 w-5" />
                          </button>
                        )}
                      </div>
                      <textarea
                        ref={inputRef}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          // Computer: Enter sends, Shift+Enter is a new line. Phone: Enter is a new line (send with the round button), like WhatsApp.
                          const isPhone = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
                          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !isPhone) {
                            e.preventDefault();
                            sendText();
                          }
                        }}
                        onPaste={(e) => {
                          const files = Array.from(e.clipboardData?.files ?? []);
                          if (files.length) {
                            e.preventDefault();
                            sendFiles(files);
                          }
                        }}
                        rows={1}
                        placeholder="הקלידי הודעה…"
                        dir="auto"
                        className="order-1 md:order-none flex-1 min-w-0 resize-none rounded-lg px-3 py-2.5 text-base md:text-[15px] outline-none bg-white max-h-48 disabled:opacity-60"
                        style={{ color: WA.ink, fieldSizing: "content" } as any}
                      />
                      <button
                        type="button"
                        onClick={sendText}
                        disabled={sending || !draft.trim()}
                        aria-label="שליחה"
                        className="order-1 md:order-none h-11 w-11 shrink-0 rounded-full flex items-center justify-center text-white transition disabled:opacity-40"
                        style={{ background: WA.accent }}
                      >
                        {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5 -scale-x-100" />}
                      </button>
                    </div>
                    <div className="hidden md:block px-3 pb-2 -mt-1 text-[11px]" style={{ color: WA.muted }}>
                      Enter לשליחה · Shift+Enter לשורה חדשה · אפשר גם להדביק או לגרור קבצים לשיחה
                      {activeBusinessLabel ? ` · נשלח מ: ${activeBusinessLabel}` : ""}
                    </div>
                  </>
                )}
              </footer>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
