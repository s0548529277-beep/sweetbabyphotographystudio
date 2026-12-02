// Client feedback quiz: link-only (noindex, not in the sitemap, not linked from anywhere), one question per screen.
// Behind the option `site_feedback` (OFF by default): while it is off this address redirects to the home page and the
// submit function refuses. Pure logic (options, validation) is in src/lib/client-feedback.ts.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Check, Star } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { requireOption } from "@/lib/require-option";
import { submitClientFeedback } from "@/lib/client-feedback.functions";
import {
  ADDON_NONE,
  ADDON_OPTIONS,
  CONSENT_LABEL,
  FEEDBACK_LIMITS,
  FEEDBACK_OPTION_KEY,
  FOUND_OPTIONS,
  LIKED_OPTIONS,
  MISSING_NONE,
  MISSING_OPTIONS,
  PRICE_OPTIONS,
  RATING_LABEL,
  type FoundId,
  type PriceId,
} from "@/lib/client-feedback";

type Search = { n?: string };

export const Route = createFileRoute("/feedback")({
  beforeLoad: () => requireOption(FEEDBACK_OPTION_KEY), // switch in /admin/options; off = back to the home page
  /** `?n=שם` greets by name and pre-fills the name field (handy when the link is sent one by one). */
  validateSearch: (s: Record<string, unknown>): Search => ({
    ...(typeof s["n"] === "string" && s["n"].trim() ? { n: s["n"].trim().slice(0, 40) } : {}),
  }),
  head: () => ({
    meta: [
      { title: "איך היה אצלנו? | Sweetbaby" },
      { name: "description", content: "שאלון קצר על החוויה בסטודיו. אפשר לדלג על כל שאלה." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: FeedbackPage,
});

/* The ONLY photos this quiz shows: the six Michal chose (2 Dec 2026), a baby and a small girl under 6, kept in /images/feedback/.
   Nine screens, six photos: holding / feeding / footprints each appear twice, never on neighbouring screens. */
const F = "/images/feedback/";
const IMG = {
  holding: F + "sister-holding-baby.jpg",
  feeding: F + "sister-feeding-baby.jpg",
  footprints: F + "footprints-flatlay.jpg",
  shelf: F + "girl-at-shelf.jpg",
  upsideDown: F + "sister-upside-down.jpg",
  sleeping: F + "sisters-sleeping.jpg",
} as const;
const PHOTO = {
  hero: IMG.holding,
  rating: IMG.feeding,
  liked: IMG.footprints,
  missing: IMG.shelf,
  addon: IMG.upsideDown,
  price: IMG.sleeping,
  found: IMG.feeding,
  final: IMG.footprints,
  done: IMG.holding,
} as const;
/** Where each photo is cropped inside the wide banner (object-position), tuned so faces and the baby stay in view. */
const POS = {
  hero: "center 54%",
  rating: "center 37%",
  liked: "center 58%",
  missing: "center 50%",
  addon: "center 65%",
  price: "center 43%",
  found: "center 37%",
  final: "center 58%",
  done: "center 54%",
} as const;

type StepId = "intro" | "rating" | "liked" | "missing" | "addon" | "price" | "priceTarget" | "found" | "final" | "done";
const QUESTIONS: StepId[] = ["rating", "liked", "missing", "addon", "price", "found", "final"];

type Answers = {
  rating: number | null;
  liked: string[];
  likedText: string;
  missing: string[];
  missingText: string;
  addons: string[];
  addonOther: string;
  price: PriceId | null;
  priceTarget: string;
  found: FoundId | null;
  foundOther: string;
  comment: string;
  name: string;
  consent: boolean;
};

const EMPTY: Answers = {
  rating: null,
  liked: [],
  likedText: "",
  missing: [],
  missingText: "",
  addons: [],
  addonOther: "",
  price: null,
  priceTarget: "",
  found: null,
  foundOther: "",
  comment: "",
  name: "",
  consent: false,
};

/** Where each answer leads. A "price was high" answer opens one extra question. */
function nextOf(id: StepId, a: Answers): StepId {
  switch (id) {
    case "rating":
      return "liked";
    case "liked":
      return "missing";
    case "missing":
      return "addon";
    case "addon":
      return "price";
    case "price":
      return a.price === "less" ? "priceTarget" : "found";
    case "priceTarget":
      return "found";
    default:
      return "final";
  }
}

const fieldClass =
  "w-full rounded-2xl border border-primary/20 bg-card px-4 py-3 text-base leading-relaxed placeholder:text-muted-foreground/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

const primaryBtn =
  "w-full rounded-full bg-primary px-8 py-4 text-lg text-primary-foreground shadow-md transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60";

/** A whole photo as a wide banner above a question (one of the six photos only). */
function Banner({ src, position = "center 40%" }: { src: string; position?: string }) {
  return (
    <div className="mb-6 overflow-hidden rounded-3xl bg-card shadow-sm">
      <img src={src} alt="" loading="lazy" className="h-32 w-full object-cover sm:h-44" style={{ objectPosition: position }} />
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        "inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-base leading-snug transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 " +
        (on ? "border-primary bg-primary text-primary-foreground" : "border-primary/20 bg-card text-foreground hover:border-primary/50")
      }
    >
      {on && <Check className="size-4" aria-hidden="true" />}
      {children}
    </button>
  );
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={
        "flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-right text-lg leading-snug transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 " +
        (on ? "border-primary bg-primary text-primary-foreground shadow-md" : "border-primary/15 bg-card text-foreground shadow-sm hover:border-primary/50")
      }
    >
      <span>{children}</span>
      {on && <Check className="size-5 shrink-0" aria-hidden="true" />}
    </button>
  );
}

function Skip({ onClick }: { onClick: () => void }) {
  return (
    <div className="mt-5 text-center">
      <button type="button" onClick={onClick} className="text-sm text-muted-foreground underline underline-offset-4">
        לדלג על השאלה
      </button>
    </div>
  );
}

function Next({ onClick, has }: { onClick: () => void; has: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "mt-6 w-full rounded-full px-8 py-4 text-lg shadow-md transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 " +
        (has ? "bg-primary text-primary-foreground" : "border border-primary/25 bg-card text-muted-foreground")
      }
    >
      {has ? "המשך" : "לדלג"}
    </button>
  );
}

function Title({ children, hint, headingRef }: { children: ReactNode; hint?: string | undefined; headingRef: { current: HTMLHeadingElement | null } }) {
  return (
    <div className="mb-5">
      <h2 ref={headingRef} tabIndex={-1} className="font-display text-2xl leading-snug text-primary outline-none md:text-3xl">
        {children}
      </h2>
      {hint && <p className="mt-1.5 text-muted-foreground">{hint}</p>}
    </div>
  );
}

function FeedbackPage() {
  const { n } = Route.useSearch();
  const send = useServerFn(submitClientFeedback);

  const [ans, setAns] = useState<Answers>({ ...EMPTY, name: n ?? "" });
  const [trail, setTrail] = useState<StepId[]>(["intro"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hp, setHp] = useState("");
  const current = trail[trail.length - 1] as StepId;

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  // Move focus to the new question so screen readers announce it.
  useEffect(() => {
    if (current === "intro") return;
    headingRef.current?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [current]);

  const go = useCallback((id: StepId) => setTrail((t) => [...t, id]), []);
  const back = () => {
    if (timer.current) clearTimeout(timer.current);
    setTrail((t) => (t.length > 1 ? t.slice(0, -1) : t));
  };
  const patch = (p: Partial<Answers>) => setAns((a) => ({ ...a, ...p }));

  /** Single-choice answer: save it, then move on after a short beat so the tap is visible. */
  const pick = (from: StepId, p: Partial<Answers>) => {
    const next = { ...ans, ...p };
    setAns(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => go(nextOf(from, next)), 280);
  };

  const toggle = (key: "liked" | "missing" | "addons", value: string, exclusive?: string) =>
    setAns((a) => {
      const cur = a[key];
      if (cur.includes(value)) return { ...a, [key]: cur.filter((x) => x !== value) };
      if (exclusive && value === exclusive) return { ...a, [key]: [value] };
      return { ...a, [key]: [...cur.filter((x) => x !== exclusive), value] };
    });

  const wroteWords = Boolean(ans.comment.trim() || ans.likedText.trim());

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await send({
        data: {
          name: ans.name,
          rating: ans.rating,
          liked: ans.liked,
          likedText: ans.likedText,
          missing: ans.missing,
          missingText: ans.missingText,
          addons: ans.addons,
          addonOther: ans.addonOther,
          price: ans.price,
          priceTarget: ans.priceTarget,
          found: ans.found,
          foundOther: ans.foundOther,
          comment: ans.comment,
          consent: wroteWords && ans.consent,
          website: hp,
        },
      });
      if (r.ok) go("done");
      else setError(r.error);
    } catch {
      setError("תקלה זמנית, אפשר לנסות שוב בעוד רגע.");
    } finally {
      setBusy(false);
    }
  };

  const skip = (from: StepId) => go(nextOf(from, ans));
  const title = (children: ReactNode, hint?: string) => (
    <Title headingRef={headingRef} hint={hint}>
      {children}
    </Title>
  );

  const shell = (content: ReactNode) => (
    <div className="flex min-h-screen flex-col bg-background" dir="rtl">
      <Header />
      <main className="flex-1">{content}</main>
      <Footer />
    </div>
  );

  // ---------- intro ----------
  if (current === "intro") {
    return shell(
      <section className="px-5 py-8 md:py-14">
        <div className="mx-auto max-w-xl text-center">
          <div className="overflow-hidden rounded-[2rem] shadow-lg">
            <img src={PHOTO.hero} alt="" className="h-72 w-full object-cover sm:h-[26rem]" style={{ objectPosition: POS.hero }} />
          </div>
          <p className="mt-8 text-sm tracking-widest text-forest">SWEETBABY</p>
          <h1 className="mt-3 font-display text-4xl leading-snug text-primary md:text-5xl">{n ? `שלום ${n}, איך היה אצלנו?` : "איך היה אצלנו?"}</h1>
          <p className="mx-auto mt-4 max-w-md text-lg leading-relaxed text-muted-foreground">
            כמה לחיצות קצרות על החוויה שלכם בסטודיו. אנחנו לומדים מהן המון, ואפשר לדלג על כל שאלה.
          </p>
          <button type="button" onClick={() => go("rating")} className={primaryBtn + " mt-8 sm:w-auto sm:min-w-64"}>
            נתחיל
          </button>
          <p className="mt-3 text-sm text-muted-foreground">פחות מדקה</p>
        </div>
      </section>,
    );
  }

  // ---------- thank you ----------
  if (current === "done") {
    const first = ans.name.trim().split(/\s+/)[0];
    return shell(
      <section className="px-5 py-8 md:py-14">
        <div className="mx-auto max-w-xl text-center">
          <div className="overflow-hidden rounded-[2rem] shadow-lg">
            <img src={PHOTO.done} alt="" className="h-64 w-full object-cover sm:h-96" style={{ objectPosition: POS.done }} />
          </div>
          <div className="mx-auto -mt-7 flex size-14 items-center justify-center rounded-full bg-background shadow-md">
            <Check className="size-7 text-forest" aria-hidden="true" />
          </div>
          <h1 ref={headingRef} tabIndex={-1} className="mt-4 font-display text-4xl leading-snug text-primary outline-none">
            {first ? `תודה רבה, ${first}` : "תודה רבה"}
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-lg leading-relaxed text-muted-foreground">על הזמן ועל המילים. זה עוזר לנו להשתפר.</p>
          <Link to="/" className="mt-8 inline-block rounded-full border border-primary/25 px-7 py-3 text-primary hover:bg-primary/5">
            לאתר
          </Link>
        </div>
      </section>,
    );
  }

  // ---------- questions ----------
  const qIndex = Math.max(0, QUESTIONS.indexOf(current === "priceTarget" ? "price" : current));
  const percent = Math.round(((qIndex + 1) / QUESTIONS.length) * 100);
  const low = ans.rating !== null && ans.rating <= 3;

  let body: ReactNode = null;

  if (current === "rating") {
    const shown = ans.rating;
    body = (
      <>
        <Banner src={PHOTO.rating} position={POS.rating} />
        {title("איך היה לכם אצלנו?")}
        <div role="group" aria-label="דירוג מ-1 עד 5" className="mt-2 flex items-center justify-center gap-1.5 sm:gap-3">
          {[1, 2, 3, 4, 5].map((v) => (
            <button
              key={v}
              type="button"
              aria-label={`${v} מתוך 5, ${RATING_LABEL[v]}`}
              aria-pressed={ans.rating === v}
              onClick={() => pick("rating", { rating: v })}
              className="rounded-full p-1.5 transition active:scale-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Star
                className={"size-11 text-primary sm:size-14 " + (shown !== null && v <= shown ? "fill-primary" : "fill-transparent")}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
        <p className="mt-3 h-7 text-center text-lg text-forest" aria-live="polite">
          {shown ? RATING_LABEL[shown] : ""}
        </p>
        <Skip onClick={() => skip("rating")} />
      </>
    );
  } else if (current === "liked") {
    body = (
      <>
        <Banner src={PHOTO.liked} position={POS.liked} />
        {title(low ? "מה כן הרגיש טוב?" : "מה הרגיש טוב?", "אפשר לבחור כמה")}
        <div className="flex flex-wrap gap-2.5">
          {LIKED_OPTIONS.map((o) => (
            <Chip key={o} on={ans.liked.includes(o)} onClick={() => toggle("liked", o)}>
              {o}
            </Chip>
          ))}
        </div>
        <input
          value={ans.likedText}
          maxLength={FEEDBACK_LIMITS.short}
          onChange={(e) => patch({ likedText: e.target.value })}
          aria-label="משהו נוסף שהרגיש טוב"
          placeholder="משהו נוסף? במילים שלכם"
          className={fieldClass + " mt-4"}
        />
        <Next onClick={() => skip("liked")} has={ans.liked.length > 0 || ans.likedText.trim().length > 0} />
      </>
    );
  } else if (current === "missing") {
    body = (
      <>
        <Banner src={PHOTO.missing} position={POS.missing} />
        {title(low ? "מה הכי הפריע או חסר?" : "מה היה חסר?", "אפשר לבחור כמה")}
        <div className="flex flex-wrap gap-2.5">
          {MISSING_OPTIONS.map((o) => (
            <Chip key={o} on={ans.missing.includes(o)} onClick={() => toggle("missing", o, MISSING_NONE)}>
              {o}
            </Chip>
          ))}
        </div>
        <input
          value={ans.missingText}
          maxLength={FEEDBACK_LIMITS.short}
          onChange={(e) => patch({ missingText: e.target.value })}
          aria-label="משהו נוסף שהיה חסר"
          placeholder="משהו אחר שהיה חסר? במילים שלכם"
          className={fieldClass + " mt-4"}
        />
        <Next onClick={() => skip("missing")} has={ans.missing.length > 0 || ans.missingText.trim().length > 0} />
      </>
    );
  } else if (current === "addon") {
    body = (
      <>
        <Banner src={PHOTO.addon} position={POS.addon} />
        {title("איזה תוסף היה משדרג את החוויה?", "אפשר לבחור כמה")}
        <div className="flex flex-wrap gap-2.5">
          {ADDON_OPTIONS.map((o) => (
            <Chip key={o} on={ans.addons.includes(o)} onClick={() => toggle("addons", o, ADDON_NONE)}>
              {o}
            </Chip>
          ))}
        </div>
        <input
          value={ans.addonOther}
          maxLength={FEEDBACK_LIMITS.short}
          onChange={(e) => patch({ addonOther: e.target.value })}
          aria-label="תוסף אחר"
          placeholder="רעיון אחר לתוסף?"
          className={fieldClass + " mt-4"}
        />
        <Next onClick={() => skip("addon")} has={ans.addons.length > 0 || ans.addonOther.trim().length > 0} />
      </>
    );
  } else if (current === "price") {
    body = (
      <>
        <Banner src={PHOTO.price} position={POS.price} />
        {title("והמחיר?")}
        <div role="group" aria-label="מה דעתכם על המחיר" className="flex flex-col gap-3">
          {PRICE_OPTIONS.map((o) => (
            <Choice key={o.id} on={ans.price === o.id} onClick={() => pick("price", { price: o.id })}>
              {o.label}
            </Choice>
          ))}
        </div>
        <Skip onClick={() => skip("price")} />
      </>
    );
  } else if (current === "priceTarget") {
    body = (
      <>
        <Banner src={PHOTO.price} position={POS.price} />
        {title("איזה מחיר היה מרגיש לכם נכון?", "תשובה קצרה, למשל סכום או טווח")}
        <input
          value={ans.priceTarget}
          maxLength={FEEDBACK_LIMITS.name}
          onChange={(e) => patch({ priceTarget: e.target.value })}
          aria-label="איזה מחיר היה מרגיש נכון"
          placeholder="למשל: 800 ש״ח"
          className={fieldClass}
        />
        <Next onClick={() => skip("priceTarget")} has={ans.priceTarget.trim().length > 0} />
      </>
    );
  } else if (current === "found") {
    body = (
      <>
        <Banner src={PHOTO.found} position={POS.found} />
        {title("איך הגעתם אלינו?")}
        <div role="group" aria-label="איך הגעתם" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {FOUND_OPTIONS.map((o) => (
            <Choice key={o.id} on={ans.found === o.id} onClick={() => (o.id === "other" ? patch({ found: o.id }) : pick("found", { found: o.id }))}>
              {o.label}
            </Choice>
          ))}
        </div>
        {ans.found === "other" ? (
          <>
            <input
              value={ans.foundOther}
              maxLength={FEEDBACK_LIMITS.short}
              onChange={(e) => patch({ foundOther: e.target.value })}
              aria-label="איך הגעתם"
              placeholder="איך?"
              className={fieldClass + " mt-4"}
            />
            <Next onClick={() => skip("found")} has />
          </>
        ) : (
          <Skip onClick={() => skip("found")} />
        )}
      </>
    );
  } else if (current === "final") {
    body = (
      <>
        <Banner src={PHOTO.final} position={POS.final} />
        {title("הערה או תגובה", "הצעד האחרון")}
        {/* honeypot: real visitors never see or fill it */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={hp}
          onChange={(e) => setHp(e.target.value)}
          className="absolute -left-[9999px] size-0 opacity-0"
        />
        <textarea
          rows={4}
          maxLength={FEEDBACK_LIMITS.comment}
          value={ans.comment}
          onChange={(e) => patch({ comment: e.target.value })}
          aria-label="הערה או תגובה"
          placeholder="כל מה שעולה לכם"
          className={fieldClass}
        />
        <label className="mt-4 block">
          <span className="text-sm text-muted-foreground">שם (לא חובה)</span>
          <input
            value={ans.name}
            maxLength={FEEDBACK_LIMITS.name}
            onChange={(e) => patch({ name: e.target.value })}
            autoComplete="name"
            className={fieldClass + " mt-1"}
          />
        </label>
        <label
          className={
            "mt-4 flex items-start gap-3 rounded-2xl border border-primary/10 bg-card p-4 text-[15px] leading-relaxed shadow-sm " +
            (wroteWords ? "" : "opacity-60")
          }
        >
          <input
            type="checkbox"
            checked={wroteWords && ans.consent}
            disabled={!wroteWords}
            onChange={(e) => patch({ consent: e.target.checked })}
            className="mt-1 size-5 accent-[var(--primary)]"
          />
          <span>
            {CONSENT_LABEL}
            <span className="mt-0.5 block text-sm text-muted-foreground">
              {wroteWords ? "רק מה שכתבתם במילים שלכם יפורסם, עם השם שכתבתם (ובלי שם אם לא כתבתם)." : "כדי לאשר פרסום צריך לכתוב משהו במילים שלכם, בהערה או בשאלה על מה שהרגיש טוב."}
            </span>
          </span>
        </label>
        {error && (
          <p className="mt-4 text-center text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <button type="button" onClick={() => void submit()} disabled={busy} className={primaryBtn + " mt-6"}>
          {busy ? "רגע…" : "שליחה"}
        </button>
      </>
    );
  }

  return shell(
    <section className="relative px-5 py-6 md:py-12">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 flex items-center gap-3">
          <button
            type="button"
            onClick={back}
            aria-label="חזרה לשאלה הקודמת"
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-primary/20 text-primary hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <ArrowRight className="size-5" aria-hidden="true" />
          </button>
          <div className="flex-1">
            <div
              className="h-2 overflow-hidden rounded-full bg-primary/10"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-label="התקדמות בשאלון"
            >
              <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${percent}%` }} />
            </div>
          </div>
          <span className="w-12 shrink-0 text-left text-sm tabular-nums text-muted-foreground">
            {qIndex + 1}/{QUESTIONS.length}
          </span>
        </div>

        <div key={current} className="text-right">
          {body}
        </div>
      </div>
    </section>,
  );
}
