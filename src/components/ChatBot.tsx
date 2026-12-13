import { HeartText } from "@/components/Heart";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  Clock3,
  Mail,
  PackageSearch,
  Plus,
  Send,
  ShoppingBag,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { chatWithBot } from "@/lib/ai.functions";
import { streamChatReply } from "@/lib/chat-stream-reader";
import { adminSetStatus } from "@/lib/admin-orders.functions";
import { supabase } from "@/integrations/supabase/client";
import { useCart } from "@/lib/cart";
import { checkItemsAvailability } from "@/lib/orders.functions";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChatBookingWizard, type WizardPrefill } from "@/components/ChatBookingWizard";
import { ChatPropsWizard } from "@/components/ChatPropsWizard";
import { describeBookingProgress, hasBookingProgress, loadBookingProgress } from "@/lib/booking-draft";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { useSiteIcon } from "@/lib/page-images";
import botAntennaHeart from "@/assets/bot-antenna-heart.png";
import heartIcon from "@/assets/heart-gradient.png";
import { heError } from "@/lib/he-errors";

type ChatUi = {
  photos?: Array<{ url: string; caption: string }>;
  products: Array<{ sku: string; name: string; price: number; img: string | null; available?: boolean }>;
  buttons: Array<{ label: string; href: string }>;
  actions: Array<{ kind: "order_status" | "booking_status" | "lead_status"; id: string; status: string; summary: string }>;
  guestPrompt?: boolean;
  /** Show the in-chat studio booking wizard (optionally prefilled). */
  wizard?: WizardPrefill;
  propsWizard?: boolean;
  /** "Continue on WhatsApp" (only for a visitor whose phone is not a kosher line; the server decides). */
  whatsapp?: { href: string };
  cartAdds?: Array<{ sku: string; name: string; price: number; quantity: number; img: string | null }>;
};
type Msg = { role: "user" | "assistant"; content: string; ui?: ChatUi };

/** Only our own images (site paths / storage) are rendered from bot markdown. */
function isSafeImg(src?: string): boolean {
  if (!src) return false;
  return (src.startsWith("/") && !src.startsWith("//")) || /^https:\/\/[a-z0-9-]+\.supabase\.co\//.test(src) || /^https:\/\/(www\.)?(sweetbabyphoto\.shop|michalsiboni\.co\.il)\//.test(src);
}

/** Small inline heart, sized to sit in a line of text — used to render the
 * 💗 in bot messages as the studio's own heart image instead of a plain
 * emoji character (which can render as a flat red/black glyph on some
 * platforms/fonts). */
function InlineHeartImg(props: { src?: string }) {
  return <img src={props.src} alt="💗" className="inline-block h-4 w-4 align-text-bottom mx-0.5" />;
}

/** Replaces every 💗 in bot text with a markdown image pointing at `heartSrc`
 * — MessageResponse (Streamdown) renders that as a real <img>, styled small
 * via the `img` component override passed alongside it. */
function withHeartImage(text: string, heartSrc: string): string {
  return linkifyPaths(text).split("💗").join(`![](${heartSrc})`);
}

const PATH_LABELS: Record<string, string> = {
  "/rental-catalog": "לקטלוג האביזרים",
  "/studio-rental": "להשכרת הסטודיו",
  "/booking": "לבחירת מועד",
  "/studio-photography": "לצילומים עם מיכל",
  "/collage-maker": "ליצירת קולאז׳",
  "/account": "לאזור האישי",
  "/contact": "ליצירת קשר",
  "/cart": "לעגלה",
  "/auth": "להתחברות",
  "/admin/leads": "ללידים",
  "/admin": "לניהול",
};

/** Turns bare site paths the bot wrote as plain text (e.g. "/rental-catalog")
 * into Markdown links, so they render as pill buttons. Skips paths already
 * inside Markdown link syntax. */
export function linkifyPaths(text: string): string {
  return text.replace(/(^|[\s:(])(\/(?:[a-z0-9-]+)(?:\/[a-z0-9-]+)*)(?=$|[\s.,!?)])/gi, (m, pre, path, offset, full) => {
    const before = full[offset - 1];
    if (pre === "(" && before === "]") return m;
    const label = PATH_LABELS[path];
    if (!label) return m;
    return `${pre === "(" ? "(" : pre}[${label}](${path})`;
  });
}

const QUICK_QUESTIONS = [
  { label: "מתי הסטודיו פנוי?", icon: CalendarDays },
  { label: "כמה עולה השכרה?", icon: Clock3 },
  { label: "האזור האישי שלי", icon: UserRound },
  { label: "הודעה למיכל", icon: Mail },
];

type ActionChip = { label: string; prompt: string; icon: typeof CalendarDays };

const CHIP_BOOK_STUDIO: ActionChip = {
  label: "לקבוע את הסטודיו",
  prompt: "אני רוצה לקבוע את הסטודיו",
  icon: CalendarDays,
};
const CHIP_BOOK_SHOOT: ActionChip = {
  label: "לקבוע צילומים עם מיכל",
  prompt: "אני רוצה לקבוע צילומים עם מיכל",
  icon: Camera,
};
const CHIP_PROPS: ActionChip = {
  label: "להזמין אביזרים",
  prompt: "אני רוצה להזמין אביזרים",
  icon: PackageSearch,
};
const CHIP_FINISH: ActionChip = {
  label: "תעזרי לי להשלים הזמנה",
  prompt: "אני באמצע הזמנה ואשמח שתעזרי לי להשלים אותה",
  icon: Sparkles,
};

type PageCtx = {
  id: string;
  /** No proactive bubble on this page (admin, contracts, payment, private galleries…). */
  quiet?: boolean;
  headline: string;
  sub: string;
  intro: string;
  chips: ActionChip[];
};

const DEFAULT_ASSIST_LINE = "אפשר לבצע איתי את כל ההזמנה בקלות — פשוט לוחצים על אחד הכפתורים 👇";

const QUIET_PREFIXES = [
  "/admin",
  "/contract",
  "/newborn/gallery",
  "/newborn/confirm",
  "/deposit",
  "/summary",
  "/thank-you",
  "/payment-failed",
  "/auth",
  "/reset-password",
  "/track",
  "/media",
  "/photo-thanks",
];

/** Which page the customer is on decides what the bot invites her to do. */
function pageContext(pathname: string): PageCtx {
  if (QUIET_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return { id: "quiet", quiet: true, headline: "", sub: "", intro: "", chips: [] };
  }
  if (pathname.startsWith("/studio-rental")) {
    return {
      id: "studio",
      headline: "רוצה לשריין את הסטודיו?",
      sub: "אני בודקת תאריכים פנויים ומסדרת איתך את כל ההזמנה — בקלות 💗",
      intro: "רואה שאת מתעניינת בהשכרת הסטודיו. אפשר לבחור איתי תאריך, לחשב מחיר ולשריין — הכל כאן, בלי למלא טפסים לבד.",
      chips: [CHIP_BOOK_STUDIO],
    };
  }
  if (pathname.startsWith("/rental-catalog") || pathname.startsWith("/items/")) {
    return {
      id: "props",
      headline: "מחפשת אביזר מסוים?",
      sub: "תכתבי לי מה בראש — אבדוק מה פנוי בתאריך שלך ואוסיף לעגלה",
      intro: "אני יכולה למצוא אביזרים לפי תיאור, לבדוק מה פנוי בתאריך שלך ולהוסיף לעגלה — פשוט תספרי לי מה את מחפשת.",
      chips: [CHIP_BOOK_STUDIO],
    };
  }
  if (pathname.startsWith("/studio-photography") || pathname === "/newborn" || pathname.startsWith("/sleep-consultant")) {
    return {
      id: "shoot",
      headline: "רוצה לקבוע צילום?",
      sub: "אפשר לסגור את כל ההזמנה דרכי — ואולי תופתעי כמה זה קל",
      intro: "אפשר לקבוע איתי צילומים, לשאול על חבילות ומחירים ולראות דוגמאות מהגלריה — הכל בשיחה אחת.",
      chips: [CHIP_BOOK_SHOOT, CHIP_BOOK_STUDIO],
    };
  }
  if (pathname.startsWith("/booking") || pathname.startsWith("/cart") || pathname.startsWith("/checkout")) {
    return {
      id: "finish",
      headline: "תקועה באמצע? אני כאן",
      sub: "אעזור להשלים את ההזמנה צעד אחרי צעד",
      intro: "אם משהו לא ברור באמצע ההזמנה — תכתבי לי ואעזור להשלים אותה, בלי לחזור להתחלה.",
      chips: [CHIP_FINISH],
    };
  }
  if (pathname === "/") {
    return {
      id: "home",
      headline: "אפשר לעשות הכל דרכי 💗",
      sub: "סטודיו, אביזרים או צילומים — אני מזמינה איתך בקלות",
      intro: "אפשר לקבוע דרכי סטודיו, צילומים עם מיכל והשכרת אביזרים — תבחרי מה מעניין אותך ואני אסדר הכל איתך.",
      chips: [CHIP_BOOK_STUDIO, CHIP_BOOK_SHOOT],
    };
  }
  return {
    id: "general",
    headline: "אני כאן לעזור 💗",
    sub: "אפשר לבצע איתי את כל ההזמנה — אולי תופתעו כמה זה קל",
    intro: "אפשר לקבוע דרכי סטודיו, צילומים או אביזרים, לבדוק זמינות ולקבל מחיר מדויק.",
    chips: [CHIP_BOOK_STUDIO, CHIP_BOOK_SHOOT],
  };
}

const ADMIN_QUICK = [
  { label: "מה יש היום ומחר?", icon: CalendarDays },
  { label: "מיילים מלקוחות שעוד לא עניתי עליהם", icon: Mail },
  { label: "כמה נכנס החודש?", icon: Clock3 },
  { label: "לידים חדשים", icon: UserRound },
];

export function ChatBot() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const isAuth = !!user;
  const cart = useCart();
  const setStatus = useServerFn(adminSetStatus);
  const [doneActions, setDoneActions] = useState<Set<string>>(new Set());
  // Fixed permanently to her chosen artwork (bot-antenna-heart.png) — this
  // used to be admin-replaceable from /admin/gallery, but that async
  // lookup could flash the old bundled avatar before the custom one
  // resolved, same class of issue as the home hero's fixed-variant fix.
  const avatarSrc = botAntennaHeart;
  // Same admin-replaceable heart used for the favicon/hero — see
  // /admin/gallery ← "סמל האתר (הלב)".
  const { url: customHeart } = useSiteIcon();
  const heartSrc = customHeart ?? heartIcon;
  const userName =
    (user?.user_metadata as { full_name?: string; name?: string } | null)?.full_name ||
    (user?.user_metadata as { full_name?: string; name?: string } | null)?.name ||
    user?.email?.split("@")[0] ||
    undefined;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const ctx = pageContext(pathname);
  const pageIntro = ctx.intro || "אפשר לקבוע דרכי סטודיו, צילומים או אביזרים, לבדוק זמינות ולקבל מחיר מדויק.";
  const greeting = isAdmin
    ? `היי מיכל 💗\nמצב ניהול: אפשר לשאול אותי על הזמנות, הכנסות, לידים ולקוחות, לבקש שאחפש במיילים ושאכין טיוטות תשובה (אני לא שולחת — רק טיוטה), ולבקש שינויי סטטוס עם כפתור אישור.`
    : `${isAuth ? `היי ${userName || ""}, אני נועה 💗` : "היי, אני נועה 💗\nהעוזרת של Sweetbaby."}\n${pageIntro}\n${DEFAULT_ASSIST_LINE}`;

  const [open, setOpen] = useState(false);
  const [showNudge, setShowNudge] = useState(false);
  const [dismissedChips, setDismissedChips] = useState<Set<string>>(new Set());
  const [messages, setMessages] = useState<Msg[]>([{ role: "assistant", content: greeting }]);
  const [loading, setLoading] = useState(false);
  // True once the first words of the streamed answer are on screen (hides the "writing…" placeholder).
  const [streaming, setStreaming] = useState(false);
  const [availOpen, setAvailOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [skuInput, setSkuInput] = useState("");
  const [availLoading, setAvailLoading] = useState(false);
  // After the customer closes the chat with the X, the launcher stays as a small
  // avatar-only bubble (never disappears) for the rest of the visit.
  const [compact, setCompact] = useState(() => {
    try {
      return typeof sessionStorage !== "undefined" && sessionStorage.getItem("sweetbaby-launcher-compact") === "1";
    } catch {
      return false;
    }
  });
  const closeChat = () => {
    setOpen(false);
    setCompact(true);
    setShowNudge(false);
    try {
      sessionStorage.setItem("sweetbaby-launcher-compact", "1");
    } catch {
      /* ignore */
    }
  };
  const isCompact = compact;
  // Auth/admin state resolves after first render — refresh the greeting
  // while the conversation hasn't started yet.
  useEffect(() => {
    setMessages((m) => (m.length === 1 && m[0].role === "assistant" ? [{ role: "assistant", content: greeting }] : m));
  }, [greeting]);
  const chat = useServerFn(chatWithBot);
  const checkAvail = useServerFn(checkItemsAvailability);

  const [sessionId] = useState(() => {
    try {
      const key = "sweetbaby-chat-session-id";
      const existing = sessionStorage.getItem(key);
      if (existing) return existing;
      const fresh = crypto.randomUUID();
      sessionStorage.setItem(key, fresh);
      return fresh;
    } catch {
      return crypto.randomUUID();
    }
  });

  // Page-aware invitation: a few seconds after the customer lands on a page
  // the bubble grows and says what the bot can do *for that page* (book the
  // studio, order props, finish a half-done order…). Shown once per page
  // type per browser session, never for the admin or on quiet pages
  // (contracts, payment, private galleries).
  const nudgeKey = `sweetbaby-chat-nudge:${ctx.id}`;
  useEffect(() => {
    setShowNudge(false);
    if (open || isAdmin || ctx.quiet || isCompact) return;
    try {
      if (sessionStorage.getItem(nudgeKey)) return;
    } catch {
      // Storage may be unavailable in privacy mode; the invitation can still appear.
    }
    const timer = setTimeout(() => {
      setShowNudge(true);
      try {
        sessionStorage.setItem(nudgeKey, "1");
      } catch {
        // No persistence is needed for the chat to work.
      }
    }, 6_000);
    return () => clearTimeout(timer);
  }, [open, isAdmin, ctx.quiet, isCompact, nudgeKey]);

  // The nudge grows the button in place (see the JSX below) instead of
  // popping a separate card. It stays long enough to read and tap a
  // button, then shrinks back to the normal compact pill on its own.
  useEffect(() => {
    if (!showNudge) return;
    const timer = setTimeout(() => setShowNudge(false), 16_000);
    return () => clearTimeout(timer);
  }, [showNudge]);

  // Lets the funnel's floating button step aside on phones while the nudge buttons are showing
  // (they would sit on top of each other) — pure CSS on the other side, see styles.css.
  useEffect(() => {
    if (!showNudge) return;
    document.body.dataset.chatNudge = "1";
    return () => {
      delete document.body.dataset.chatNudge;
    };
  }, [showNudge]);

  const startFromChip = (prompt: string) => {
    setOpen(true);
    setShowNudge(false);
    void send(prompt);
  };

  // Lets the floating button be dragged a little out of the way (e.g. if it
  // covers something on the page) without that drag being mistaken for a
  // click that opens the chat — a real click never moves the pointer past
  // the small threshold below, so `moved` stays false and the click fires
  // normally.
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const dragState = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const justDraggedRef = useRef(false);

  const onDragPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    dragState.current = { startX: e.clientX, startY: e.clientY, origX: dragPos.x, origY: dragPos.y, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDragPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const ds = dragState.current;
    if (!ds) return;
    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) ds.moved = true;
    if (ds.moved) setDragPos({ x: ds.origX + dx, y: ds.origY + dy });
  };
  const onDragPointerUp = () => {
    if (dragState.current?.moved) justDraggedRef.current = true;
    dragState.current = null;
  };
  const handleBubbleClick = () => {
    if (justDraggedRef.current) {
      justDraggedRef.current = false;
      return;
    }
    setOpen(true);
    setShowNudge(false);
  };

  // Opens the in-chat studio booking wizard (no model call, instant).
  const [closedWizards, setClosedWizards] = useState<Set<number>>(new Set());
  const openWizard = (prefill: WizardPrefill = {}) => {
    setOpen(true);
    setShowNudge(false);
    setMessages((m) => [
      ...m,
      { role: "assistant", content: "בשמחה 💗 נעבור על זה יחד, שלב אחרי שלב — אפשר תמיד לחזור אחורה.", ui: { products: [], buttons: [], actions: [], wizard: prefill } },
    ]);
  };

  const openPropsWizard = () => {
    setOpen(true);
    setShowNudge(false);
    setMessages((m) => [
      ...m,
      { role: "assistant", content: "בשמחה 💗 נבחר תאריכים, נעבור על הפריטים בעגלה ונסגור — אפשר תמיד לחזור אחורה.", ui: { products: [], buttons: [], actions: [], propsWizard: true } },
    ]);
  };

  const send = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading) return;
    if (text === CHIP_PROPS.prompt && !isAdmin) {
      openPropsWizard();
      return;
    }
    if (text === CHIP_BOOK_STUDIO.prompt) {
      openWizard();
      return;
    }
    const next: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setLoading(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const payload = {
        accessToken: sess.session?.access_token,
        messages: next.map(({ role, content }) => ({ role, content: content.slice(0, 6000) })).slice(-20),
        userName,
        isAuthenticated: isAuth,
        sessionId,
        bookingProgress: isAdmin ? undefined : describeBookingProgress() || undefined,
        cartLines: cart.lines.slice(0, 40).map((l) => ({
          sku: String(l.sku).slice(0, 40),
          name: String(l.name).slice(0, 120),
          quantity: Math.max(1, Math.min(99, l.quantity)),
          price: Number(l.price) || 0,
        })),
      };
      // 2026-11-02: the answer appears while it is being written. If the
      // stream cannot be opened at all, fall back to the normal request.
      let res: { reply: string; ui?: ChatUi } | null = null;
      try {
        res = await streamChatReply(payload, (partial) => {
          if (partial) {
            setStreaming(true);
            setMessages([...next, { role: "assistant", content: partial }]);
          } else {
            setStreaming(false);
            setMessages(next);
          }
        });
      } catch (streamError) {
        // Broke after it started: do not re-run the turn (it may have had side effects).
        throw streamError;
      }
      if (!res) res = await chat({ data: payload });
      // Items the bot added to the customer's cart: put them into her real cart now (once per reply).
      for (const a of res.ui?.cartAdds ?? []) {
        cart.add({ id: a.sku, sku: a.sku, name: a.name, price: a.price, image_url: a.img }, a.quantity);
      }
      setMessages([...next, { role: "assistant", content: res.reply || "…", ui: res.ui }]);
    } catch (error) {
      console.error("[SWEETBABY] chat bot request failed", error);
      setMessages([
        ...next,
        {
          role: "assistant",
          content:
            "יש לי רגע קטן של עומס 💗 נסי שוב בעוד דקה. אם דחוף, מיכל זמינה ב־054-8529277 או במייל m0548529277@gmail.com.",
        },
      ]);
    } finally {
      setStreaming(false);
      setLoading(false);
    }
  };

  // "להמשיך בצ'אט" buttons in the emails land here as /?chat=<kind>.<id8>.<date>:
  // open the bot with a first message about that order. Only a validated
  // short id and date are used — the sentence is built here, never taken
  // from the URL.
  const chatParamHandled = useRef(false);
  useEffect(() => {
    if (chatParamHandled.current || isAdmin) return;
    let raw: string | null = null;
    try {
      raw = new URLSearchParams(window.location.search).get("chat");
    } catch {
      return;
    }
    if (!raw) return;
    chatParamHandled.current = true;
    const [kind, id = "", date = ""] = raw.split(".");
    const ref = /^[0-9a-f]{8}$/i.test(id) ? ` #${id}` : "";
    const when = /^\d{4}-\d{2}-\d{2}$/.test(date) ? ` לתאריך ${date.split("-").reverse().join("/")}` : "";
    const texts: Record<string, string> = {
      booking: `היי, אני כותבת בקשר להזמנת הסטודיו${ref}${when}. אשמח לעזרה.`,
      order: `היי, אני כותבת בקשר להזמנת האביזרים${ref}${when}. אשמח לעזרה.`,
      arrival: `אפשר הוראות הגעה לסטודיו? זה בקשר להזמנה${ref}${when}.`,
      reschedule: `אני רוצה לשנות את המועד של ההזמנה${ref}${when}.`,
      props: `אני רוצה להוסיף אביזרים להזמנה${ref}${when}.`,
      help: "היי, אשמח לעזרה בהזמנה.",
    };
    const text = texts[kind];
    if (!text) return;
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("chat");
      window.history.replaceState(null, "", u.toString());
    } catch {
      // The param just stays in the address bar; harmless.
    }
    setOpen(true);
    setShowNudge(false);
    void send(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // The customer approved, inside the chat, to continue as a guest (no registration): open an
  // anonymous session (same one /booking's "continue as guest" uses) and let the bot carry on.
  const [guestBusy, setGuestBusy] = useState(false);
  const continueAsGuest = async () => {
    if (guestBusy || loading) return;
    setGuestBusy(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) {
        const { error } = await supabase.auth.signInAnonymously();
        if (error) throw error;
      }
      await send("אישרתי להמשיך כאורחת בלי הרשמה — בואי נמשיך עם ההזמנה כאן בצ׳אט.");
    } catch {
      setMessages((m) => [...m, { role: "assistant", content: "לא הצלחתי לפתוח מצב אורחת כרגע 💗 אפשר לנסות שוב, או להתחבר דרך /auth." }]);
    } finally {
      setGuestBusy(false);
    }
  };

  const addToCart = (p: ChatUi["products"][number]) => {
    cart.add({ id: p.sku, sku: p.sku, name: p.name, price: p.price, image_url: p.img });
    toast.success(`${p.name} נוסף לעגלה`);
  };

  const runAction = async (a: ChatUi["actions"][number]) => {
    const key = `${a.kind}:${a.id}:${a.status}`;
    try {
      if (a.kind === "lead_status") {
        const { error } = await (supabase as any)
          .from("inquiry_leads")
          .update({ status: a.status, updated_at: new Date().toISOString() })
          .eq("id", a.id);
        if (error) throw error;
      } else {
        await setStatus({ data: { kind: a.kind === "order_status" ? "order" : "booking", id: a.id, status: a.status } });
      }
      setDoneActions((s) => new Set(s).add(key));
      toast.success("עודכן ✓");
    } catch (e) {
      toast.error(heError(e, "העדכון נכשל"));
    }
  };

  const runAvailability = async () => {
    if (!dateFrom || !dateTo) return;
    const skus = skuInput
      .split(/[,\s]+/)
      .map((sku) => sku.trim())
      .filter(Boolean);
    if (skus.length === 0) {
      setMessages((current) => [
        ...current,
        { role: "assistant", content: "כתבי מק״טים מופרדים בפסיק, לדוגמה: 461, 483, 510." },
      ]);
      return;
    }
    setAvailLoading(true);
    try {
      const result = await checkAvail({ data: { skus, from: dateFrom, to: dateTo } });
      const lines = [`בדקתי זמינות לתאריכים ${dateFrom}–${dateTo}:`];
      for (const sku of skus) {
        const item = result[sku];
        if (!item) lines.push(`• מק״ט ${sku}: לא נמצא בקטלוג`);
        else lines.push(`• מק״ט ${sku}: ${item.available > 0 ? "פנוי ✓" : "תפוס בתאריכים האלה"}`);
      }
      lines.push("אפשר להמשיך לבחירה בקטלוג האביזרים: /rental-catalog");
      setMessages((current) => [...current, { role: "assistant", content: lines.join("\n") }]);
      setAvailOpen(false);
    } catch {
      setMessages((current) => [
        ...current,
        { role: "assistant", content: "לא הצלחתי לבדוק את המלאי כרגע. נסי שוב בעוד רגע 💗" },
      ]);
    } finally {
      setAvailLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 ${open ? "z-[110]" : "z-[100]"} font-body sm:bottom-6 sm:left-6`}
      // the drag offset moves only the closed bubble — when the chat window is open it must stay on-screen
      style={!open && (dragPos.x || dragPos.y) ? { transform: `translate(${dragPos.x}px, ${dragPos.y}px)` } : undefined}
    >
      {!open && isCompact && (
        <button
          type="button"
          onPointerDown={onDragPointerDown}
          onPointerMove={onDragPointerMove}
          onPointerUp={onDragPointerUp}
          onPointerCancel={onDragPointerUp}
          onClick={handleBubbleClick}
          aria-label="פתיחת הצ׳אט עם נועה"
          className="group relative flex size-12 items-center justify-center overflow-hidden rounded-full border-2 border-white/70 bg-white/85 opacity-90 shadow-[0_10px_28px_-12px_color-mix(in_oklab,var(--color-ink)_42%,transparent)] transition hover:scale-105 hover:opacity-100 active:scale-95 touch-none select-none"
        >
          <img src={avatarSrc} alt="" width={768} height={768} className="h-full w-full object-contain" />
          <span className="absolute bottom-0.5 right-0.5 size-3 rounded-full border-2 border-white bg-accent shadow-sm" />
        </button>
      )}

      {!open && !isCompact && (
        <div className="flex flex-col items-start gap-2">
        {showNudge && ctx.chips.length > 0 && (
          <div className="flex max-w-[min(340px,calc(100vw-32px))] flex-wrap gap-1.5 sm:gap-2 animate-in fade-in slide-in-from-bottom-2 duration-500">
            {ctx.chips.filter((c) => !dismissedChips.has(c.label)).map(({ label, prompt, icon: Icon }) => (
              <span key={label} className="relative inline-flex">
                <button
                  type="button"
                  onClick={() => startFromChip(prompt)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-lg transition hover:scale-[1.04] hover:bg-primary/90 active:scale-95"
                >
                  <Icon className="size-4" />
                  {label}
                </button>
                <button
                  type="button"
                  aria-label={`הסתרת "${label}"`}
                  onClick={() => setDismissedChips((d) => new Set(d).add(label))}
                  className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-md hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
        <button
          type="button"
          onPointerDown={onDragPointerDown}
          onPointerMove={onDragPointerMove}
          onPointerUp={onDragPointerUp}
          onPointerCancel={onDragPointerUp}
          onClick={handleBubbleClick}
          aria-label="פתיחת הצ׳אט עם נועה"
          className={`group relative flex items-center gap-3 rounded-full border border-bone/60 bg-gradient-to-br from-bone via-bone to-sand/40 pr-2.5 pl-5 text-foreground shadow-[0_22px_55px_-18px_color-mix(in_oklab,var(--color-ink)_42%,transparent)] ring-1 ring-white/40 transition-all duration-500 hover:scale-[1.04] active:scale-95 touch-none select-none ${
            showNudge ? "py-4 pl-7 max-w-[min(340px,calc(100vw-32px))] ring-2 ring-accent/60 max-sm:!p-1.5 max-sm:gap-0" : "py-2.5 max-sm:!p-1.5 max-sm:gap-0"
          }`}
        >
          <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
            <span className="absolute -right-6 -top-8 size-24 rounded-full bg-white/30 blur-2xl transition-opacity duration-500 group-hover:opacity-80" />
          </span>
          <span className="relative flex size-14 sm:size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/70 bg-white/85 shadow-inner">
            <img
              src={avatarSrc}
              alt=""
              width={768}
              height={768}
              className="h-full w-full object-contain"
            />
            <span className="absolute bottom-1 right-1 size-3.5 rounded-full border-2 border-white bg-accent shadow-sm" />
          </span>
          {showNudge ? (
            <span className="relative hidden text-right sm:block">
              <span className="block text-base font-bold leading-snug text-ink"><HeartText text={ctx.headline} kind="bot" /></span>
              <span className="mt-1 block text-xs font-medium leading-snug text-ink-soft"><HeartText text={ctx.sub} kind="bot" /></span>
            </span>
          ) : (
            <span className="relative hidden text-right sm:block">
              <span className="block text-[11px] font-semibold leading-none text-ink-soft">
                נועה · זמינה עכשיו
              </span>
              <span className="mt-1 block text-base font-bold leading-tight text-ink">
                איך אפשר לעזור?
              </span>
            </span>
          )}
        </button>
        </div>
      )}

      {open && (
        <section
          aria-label="צ׳אט עם נועה"
          className="flex h-[min(680px,calc(100dvh-32px))] w-[min(410px,calc(100vw-32px))] origin-bottom-left animate-in flex-col overflow-hidden rounded-2xl border border-secondary bg-card shadow-[0_30px_80px_-28px_color-mix(in_oklab,var(--color-primary)_45%,transparent)] zoom-in-95 duration-300"
        >
          <header className="relative overflow-hidden border-b border-secondary bg-secondary/70 px-4 py-3.5">
            <div className="absolute inset-y-0 left-0 w-24 bg-accent/20 blur-2xl" />
            <div className="relative flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative flex size-12 shrink-0 items-center justify-center rounded-full border border-card bg-card/80 shadow-sm">
                  <img
                    src={avatarSrc}
                    alt="נועה, העוזרת של Sweetbaby"
                    width={768}
                    height={768}
                    className="size-11 object-contain p-0.5"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-card bg-accent" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xl leading-none text-foreground">נועה</h2>
                    {isAdmin ? (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                        מצב מנהלת 👑
                      </span>
                    ) : (
                      <span className="rounded-full bg-card/70 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        העוזרת של Sweetbaby
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <Check className="size-3 text-accent" /> {isAdmin ? "מחוברת כמנהלת — כלי ניהול פעילים" : "בודקת יומן ומלאי בזמן אמת"}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  onClick={() => {
                    setMessages([{ role: "assistant", content: greeting }]);
                    setDoneActions(new Set());
                  }}
                  aria-label="שיחה חדשה"
                  title="שיחה חדשה"
                  variant="ghost"
                  size="sm"
                  className="h-8 rounded-full border border-border/50 bg-card/70 px-2 text-[11px] hover:bg-card"
                >
                  שיחה חדשה
                </Button>
                <Button
                  onClick={closeChat}
                  aria-label="סגירת הצ׳אט"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 rounded-full border border-border/50 bg-card/70 hover:bg-card"
                >
                  <X className="size-4" />
                </Button>
              </div>
            </div>
          </header>

          <Conversation className="bg-background/65">
            <ConversationContent className="gap-4 px-4 py-5">
              {messages.map((message, index) => (
                <Message
                  key={`${message.role}-${index}`}
                  from={message.role}
                  className="max-w-[90%]"
                >
                  {message.role === "assistant" && (
                    <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
                      <img
                        src={avatarSrc}
                        alt=""
                        width={768}
                        height={768}
                        loading="lazy"
                        className="size-6 rounded-full bg-secondary/60 object-contain p-0.5"
                      />
                      נועה
                    </div>
                  )}
                  <MessageContent
                    className={
                      message.role === "user"
                        ? "rounded-2xl rounded-bl-sm bg-primary px-4 py-3 text-primary-foreground"
                        : "leading-6"
                    }
                  >
                    <MessageResponse
                      className="text-sm leading-6"
                      components={{
                        a: ({ href, children }: any) => {
                          const h = String(href || "");
                          const internal = h.startsWith("/") || /^https?:\/\/(www\.)?sweetbabyphoto\.shop/.test(h);
                          const path = internal ? h.replace(/^https?:\/\/(www\.)?sweetbabyphoto\.shop/, "") || "/" : h;
                          const cls = "my-1 inline-flex items-center gap-1 rounded-full border border-primary/40 bg-secondary/60 px-3 py-1 text-xs font-medium text-primary no-underline shadow-sm transition hover:bg-primary hover:text-primary-foreground";
                          return internal ? (
                            <a href={path} className={cls} onClick={(e) => { e.preventDefault(); setOpen(false); navigate({ to: path as any }); }}>{children} ←</a>
                          ) : (
                            <a href={h} target="_blank" rel="noopener noreferrer" className={cls}>{children} ↗</a>
                          );
                        },
                        img: (props: any) =>
                          props.src === heartSrc ? (
                            <InlineHeartImg src={heartSrc} />
                          ) : isSafeImg(props.src) ? (
                            <img
                              src={props.src}
                              alt={props.alt || ""}
                              loading="lazy"
                              className="my-2 max-h-56 rounded-xl object-cover"
                            />
                          ) : null,
                      }}
                    >
                      {withHeartImage(message.content, heartSrc)}
                    </MessageResponse>
                  </MessageContent>
                  {!!message.ui?.photos?.length && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {message.ui.photos.map((photo) => (
                        <a key={photo.url} href={photo.url} target="_blank" rel="noopener noreferrer" aria-label={photo.caption || "פתיחת תמונה מהגלריה"}>
                          <img src={photo.url} alt={photo.caption || "צילום מהגלריה של מיכל"} loading="lazy" className="aspect-[3/4] w-full rounded-lg object-cover" />
                        </a>
                      ))}
                    </div>
                  )}
                  {message.ui && message.ui.products.length > 0 && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {message.ui.products.map((p) => {
                        const inCart = cart.lines.some((l) => l.sku === p.sku);
                        return (
                          <div key={p.sku} className="overflow-hidden rounded-xl border border-secondary bg-card shadow-sm">
                            {p.img ? (
                              <img src={p.img} alt={p.name} loading="lazy" className="aspect-square w-full object-cover" />
                            ) : (
                              <div className="flex aspect-square w-full items-center justify-center bg-secondary/40 text-muted-foreground">
                                <PackageSearch className="size-6" />
                              </div>
                            )}
                            <div className="p-2">
                              <p className="line-clamp-2 text-xs font-semibold leading-snug">{p.name}</p>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                מק״ט {p.sku} · {p.price}₪
                                {p.available === false ? " · תפוס בתאריכים" : p.available ? " · פנוי ✓" : ""}
                              </p>
                              <Button
                                size="sm"
                                variant={inCart ? "secondary" : "default"}
                                disabled={inCart || p.available === false}
                                onClick={() => addToCart(p)}
                                className="mt-1.5 h-7 w-full rounded-full text-[11px]"
                              >
                                {inCart ? (
                                  <>
                                    <Check className="size-3" /> בעגלה
                                  </>
                                ) : (
                                  <>
                                    <Plus className="size-3" /> הוספה לעגלה
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {message.ui && (message.ui.buttons.length > 0 || message.ui.products.length > 0) && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {message.ui.buttons.map((b) => (
                        <Button key={b.href + b.label} asChild size="sm" variant="outline" className="h-8 rounded-full border-primary/40 text-xs">
                          <Link to={b.href} onClick={() => setOpen(false)}>
                            {b.label}
                          </Link>
                        </Button>
                      ))}
                      {message.ui.products.length > 0 && !message.ui.buttons.some((b) => b.href === "/cart") && cart.count > 0 && (
                        <Button asChild size="sm" variant="outline" className="h-8 rounded-full border-primary/40 text-xs">
                          <Link to="/cart" onClick={() => setOpen(false)}>
                            <ShoppingBag className="size-3.5" /> לעגלה ({cart.count})
                          </Link>
                        </Button>
                      )}
                    </div>
                  )}
                  {message.ui?.whatsapp && /^https:\/\/wa\.me\/\d+/.test(message.ui.whatsapp.href) && (
                    <div className="mt-2">
                      <a
                        href={message.ui.whatsapp.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/40 px-3 text-xs text-foreground transition hover:bg-primary/5"
                      >
                        <svg viewBox="0 0 24 24" className="size-3.5 text-[#2f9e5b]" fill="currentColor" aria-hidden="true">
                          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 12.04 2Z" />
                        </svg>
                        המשך בוואטסאפ
                      </a>
                    </div>
                  )}
                  {message.ui?.wizard && !closedWizards.has(index) && (
                    <ChatBookingWizard
                      prefill={message.ui.wizard}
                      onClose={() => setClosedWizards((s) => new Set(s).add(index))}
                      onBooked={(r) =>
                        setMessages((m) => [...m, { role: "assistant", content: `${r.summary} כדי לאשר סופית צריך לשלם את המקדמה בכפתור למעלה 💗` }])
                      }
                    />
                  )}
                  {message.ui?.propsWizard && !closedWizards.has(index) && (
                    <ChatPropsWizard
                      onClose={() => setClosedWizards((s) => new Set(s).add(index))}
                      onOrdered={(summary) => setMessages((m) => [...m, { role: "assistant", content: `${summary} כדי לאשר סופית צריך לשלם בכפתור למעלה 💗` }])}
                    />
                  )}
                  {message.ui?.guestPrompt && index === messages.length - 1 && !user && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" className="h-8 rounded-full text-xs" disabled={guestBusy || loading} onClick={continueAsGuest}>
                        להמשיך כאורחת (בלי הרשמה)
                      </Button>
                      <Button asChild size="sm" variant="outline" className="h-8 rounded-full border-primary/40 text-xs">
                        <Link to="/auth" onClick={() => setOpen(false)}>
                          להתחברות
                        </Link>
                      </Button>
                    </div>
                  )}
                  {message.ui?.actions?.map((a) => {
                    const key = `${a.kind}:${a.id}:${a.status}`;
                    const done = doneActions.has(key);
                    return (
                      <div key={key} className="mt-2 rounded-xl border border-accent/50 bg-accent/10 p-2.5 text-xs">
                        <p className="mb-2 font-medium">{a.summary || `שינוי סטטוס ל-${a.status}`}</p>
                        <Button size="sm" disabled={done} onClick={() => runAction(a)} className="h-7 rounded-full text-[11px]">
                          {done ? "בוצע ✓" : "אישור וביצוע"}
                        </Button>
                      </div>
                    );
                  })}
                </Message>
              ))}
              {loading && !streaming && (
                <Message from="assistant">
                  <MessageContent className="flex-row items-center gap-2 text-muted-foreground">
                    <img
                      src={avatarSrc}
                      alt=""
                      width={768}
                      height={768}
                      loading="lazy"
                      className="size-7 rounded-full bg-secondary/60 object-contain p-0.5"
                    />
                    <Shimmer className="text-sm">נועה בודקת בשבילך...</Shimmer>
                  </MessageContent>
                </Message>
              )}
            </ConversationContent>
            <ConversationScrollButton className="bottom-3" aria-label="גלילה להודעה האחרונה" />
          </Conversation>

          <div className="border-t border-secondary/70 bg-card px-3 pt-3">
            {messages.length <= 1 && !loading && !isAdmin && (
              <div className="mb-3 grid gap-2">
                <div className="flex flex-wrap gap-2">
                  {hasBookingProgress(loadBookingProgress()) && (
                    <Button onClick={() => openWizard()} size="sm" className="rounded-full bg-accent px-4 text-accent-foreground shadow-sm hover:bg-accent/90">
                      <Sparkles />
                      להמשיך את ההזמנה שהתחלתי
                    </Button>
                  )}
                  {[...ctx.chips, ...[CHIP_BOOK_STUDIO, CHIP_BOOK_SHOOT, CHIP_PROPS].filter((c) => !ctx.chips.includes(c))]
                    .slice(0, 3)
                    .map(({ label, prompt, icon: Icon }) => (
                      <Button
                        key={label}
                        onClick={() => send(prompt)}
                        size="sm"
                        className="rounded-full bg-primary px-4 text-primary-foreground shadow-sm hover:bg-primary/90"
                      >
                        <Icon />
                        {label}
                      </Button>
                    ))}
                </div>
                <div className="flex flex-wrap gap-2 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-1 max-sm:[scrollbar-width:none]">
                  {QUICK_QUESTIONS.map(({ label, icon: Icon }) => (
                    <Button
                      key={label}
                      onClick={() => send(label)}
                      variant="outline"
                      size="sm"
                      className="max-sm:shrink-0 rounded-full border-secondary bg-secondary/25 text-foreground shadow-none hover:bg-secondary/55"
                    >
                      <Icon />
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {messages.length <= 1 && !loading && isAdmin && (
              <div className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                {ADMIN_QUICK.map(({ label, icon: Icon }) => (
                  <Button
                    key={label}
                    onClick={() => send(label)}
                    variant="outline"
                    size="sm"
                    className="shrink-0 rounded-full border-secondary bg-secondary/25 text-foreground shadow-none hover:bg-secondary/55"
                  >
                    <Icon />
                    {label}
                  </Button>
                ))}
              </div>
            )}

            <div className="mb-3 overflow-hidden rounded-xl border border-secondary/80 bg-secondary/20">
              <Button
                onClick={() => setAvailOpen((value) => !value)}
                variant="ghost"
                className="h-10 w-full justify-between rounded-none px-3 text-sm hover:bg-secondary/30"
              >
                <span className="flex items-center gap-2">
                  <PackageSearch />
                  בדיקת אביזרים לפי מק״ט
                </span>
                <ChevronDown className={`transition-transform ${availOpen ? "rotate-180" : ""}`} />
              </Button>
              {availOpen && (
                <div className="grid gap-2 border-t border-secondary/70 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-muted-foreground">
                      מתאריך
                      <Input
                        type="date"
                        value={dateFrom}
                        onChange={(event) => setDateFrom(event.target.value)}
                        className="mt-1 bg-card"
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      עד תאריך
                      <Input
                        type="date"
                        value={dateTo}
                        onChange={(event) => setDateTo(event.target.value)}
                        className="mt-1 bg-card"
                      />
                    </label>
                  </div>
                  <Input
                    value={skuInput}
                    onChange={(event) => setSkuInput(event.target.value)}
                    placeholder="מק״טים, לדוגמה: 461, 483"
                    className="bg-card"
                  />
                  <Button
                    onClick={runAvailability}
                    disabled={availLoading || !dateFrom || !dateTo}
                    size="sm"
                    className="rounded-lg"
                  >
                    {availLoading ? "בודקת מלאי..." : "בדיקת זמינות"}
                  </Button>
                </div>
              )}
            </div>

            <PromptInput onSubmit={({ text }) => send(text)} className="pb-3">
              <PromptInputTextarea
                aria-label="כתיבת הודעה לנועה"
                placeholder="כתבי לי מה תרצי לדעת..."
                className="min-h-14 max-h-28 px-3 pt-3 text-sm"
              />
              <PromptInputFooter className="justify-between border-t border-secondary/50 px-2 py-2">
                <span className="pr-1 text-[10px] text-muted-foreground">
                  נועה היא בוט AI ועלולה לטעות לעיתים
                </span>
                <PromptInputSubmit
                  status={loading ? "submitted" : "ready"}
                  disabled={loading}
                  aria-label="שליחת הודעה"
                  className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  <Send className="size-4" />
                </PromptInputSubmit>
              </PromptInputFooter>
            </PromptInput>
          </div>
        </section>
      )}
    </div>
  );
}
