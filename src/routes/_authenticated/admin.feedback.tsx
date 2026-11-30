// Results of the client feedback quiz (/feedback). Behind the option `site_feedback` (OFF by default): the menu row, this page
// and the server functions all follow the switch. Answers are one kv row each in app_settings (see client-feedback.ts).
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, MessageSquareHeart, Star, Trash2, Link2, CheckCheck, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { AdminPageHeader, AdminCard, StatTile, EmptyState, AdminChips } from "@/components/admin/AdminUI";
import { deleteClientFeedback, listClientFeedback, setFeedbackApproved } from "@/lib/client-feedback.functions";
import { getSiteOptions } from "@/lib/site-options.functions";
import { isOptionOn, type OptionsMap } from "@/lib/site-options";
import {
  FEEDBACK_OPTION_KEY,
  FOUND_LABEL,
  PRICE_LABEL,
  percent,
  summarizeFeedback,
  type Bar,
  type StoredFeedback,
} from "@/lib/client-feedback";
import { fullHebrewDate } from "@/lib/hebrew-date";
import { heError } from "@/lib/he-errors";

export const Route = createFileRoute("/_authenticated/admin/feedback")({
  // While the option is off the page is not served: back to the options center, where it can be switched on.
  beforeLoad: async () => {
    let options: OptionsMap = {};
    try {
      options = await getSiteOptions();
    } catch {
      /* unreadable settings = defaults (off) */
    }
    if (!isOptionOn(options, FEEDBACK_OPTION_KEY)) throw redirect({ to: "/admin/options" });
  },
  head: () => ({ meta: [{ title: "חוות דעת מלקוחות | ניהול" }] }),
  component: FeedbackAdmin,
});

const FEEDBACK_URL = "https://sweetbabyphoto.shop/feedback";
const QUERY_KEY = ["client-feedback"] as const;

type Filter = "all" | "consent" | "approved";

function Bars({ title, bars, total }: { title: string; bars: Bar[]; total: number }) {
  return (
    <AdminCard title={title} description={total ? `${total} ענו` : "עוד אין תשובות"}>
      <div className="space-y-2">
        {bars.map((b) => (
          <div key={b.label} className="flex items-center gap-3 text-sm">
            <div className="w-32 shrink-0 sm:w-48">{b.label}</div>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-primary/10" aria-hidden="true">
              <div className="h-full rounded-full bg-primary" style={{ width: `${percent(b.n, total)}%` }} />
            </div>
            <div className="w-16 text-left tabular-nums text-muted-foreground">
              {b.n}
              {total ? ` · ${percent(b.n, total)}%` : ""}
            </div>
          </div>
        ))}
      </div>
    </AdminCard>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 align-middle" role="img" aria-label={`${value} מתוך 5`}>
      {[1, 2, 3, 4, 5].map((v) => (
        <Star key={v} className={"size-4 text-primary " + (v <= value ? "fill-primary" : "fill-transparent")} aria-hidden="true" />
      ))}
    </span>
  );
}

function Line({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="text-sm leading-relaxed">
      <span className="text-muted-foreground">{label}: </span>
      <span className="whitespace-pre-line">{value}</span>
    </div>
  );
}

const join = (tags: string[], extra?: string | null, extraLabel = "בנוסף") =>
  [...tags, extra ? `${extraLabel}: ${extra}` : ""].filter(Boolean).join(", ");

function FeedbackAdmin() {
  const qc = useQueryClient();
  const runList = useServerFn(listClientFeedback);
  const runApprove = useServerFn(setFeedbackApproved);
  const runDelete = useServerFn(deleteClientFeedback);
  const [filter, setFilter] = useState<Filter>("all");

  const { data, isLoading, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<StoredFeedback[]> => (await runList({})).rows,
  });
  const rows = data ?? [];
  const stats = useMemo(() => summarizeFeedback(rows), [rows]);
  const visible = rows.filter((r) => (filter === "consent" ? r.consent : filter === "approved" ? r.approved : true));

  const approve = useMutation({
    mutationFn: (v: { id: string; approved: boolean }) => runApprove({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
    onError: (e: unknown) => toast.error(heError((e as { message?: string })?.message) || "לא נשמר"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => runDelete({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
    onError: () => toast.error("לא נמחק"),
  });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(FEEDBACK_URL);
      toast.success("הקישור הועתק");
    } catch {
      toast.error("לא הצלחתי להעתיק, הקישור מופיע בשורה");
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={MessageSquareHeart}
        eyebrow="הזמנות ולקוחות"
        title="חוות דעת מלקוחות"
        description={'התשובות לשאלון הקצר שאפשר לשלוח ללקוחות אחרי צילום או השכרה. המתג "מאושר לפרסום" הוא סימון בלבד, הוא עדיין לא מפרסם שום דבר באתר.'}
      />

      <AdminCard title="הקישור לשליחה ללקוחות" icon={Link2} description="השאלון לא מקושר מהאתר ולא מופיע בגוגל. רק מי שקיבלה את הקישור יכולה למלא.">
        <button
          type="button"
          onClick={copyLink}
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-primary/15 px-4 py-3 text-sm hover:bg-cream/60"
          dir="ltr"
        >
          <span className="truncate">{FEEDBACK_URL}</span>
          <Copy className="size-4 shrink-0 opacity-60" aria-hidden="true" />
        </button>
        <p className="mt-2 text-xs text-muted-foreground">
          כדי שהעמוד יפתח בברכה אישית, אפשר להוסיף שם בסוף הקישור, למשל <span dir="ltr">?n=רחל</span>
        </p>
      </AdminCard>

      {isLoading ? (
        <div className="py-10 text-center text-sm text-muted-foreground">טוענת…</div>
      ) : error ? (
        <EmptyState title="לא הצלחתי לטעון את התשובות" text="אפשר לרענן את העמוד ולנסות שוב." />
      ) : rows.length === 0 ? (
        <EmptyState icon={MessageSquareHeart} title="עדיין לא התקבלו תשובות" text="כשלקוחה תמלא את השאלון, התשובה שלה תופיע כאן." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="תשובות" value={stats.total} />
            <StatTile
              label="ציון ממוצע"
              value={stats.average !== null ? stats.average.toFixed(1) : "—"}
              hint={stats.rated ? `מתוך ${stats.rated} שדירגו` : undefined}
              tone="good"
            />
            <StatTile label="הסכימו לפרסום" value={stats.consentCount} icon={ThumbsUp} />
            <StatTile label="מאושרות לפרסום" value={stats.approvedCount} icon={CheckCheck} tone="good" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Bars title="הציונים" bars={stats.ratings} total={stats.rated} />
            <Bars title="והמחיר?" bars={stats.price.bars} total={stats.price.answered} />
            <Bars title="מה הרגיש טוב" bars={stats.liked.bars} total={stats.liked.answered} />
            <Bars title="מה היה חסר" bars={stats.missing.bars} total={stats.missing.answered} />
            <Bars title="איזה תוסף היה משדרג" bars={stats.addons.bars} total={stats.addons.answered} />
            <Bars title="איך הגיעו אלינו" bars={stats.found.bars} total={stats.found.answered} />
          </div>

          {stats.priceTargets.length > 0 && (
            <AdminCard title="המחיר שהיה מרגיש נכון" description="למי שענו שהמחיר היה גבוה">
              <p className="text-sm">{stats.priceTargets.join(" · ")}</p>
            </AdminCard>
          )}

          <AdminChips
            items={[
              { key: "all", label: "כל התשובות", count: rows.length },
              { key: "consent", label: "הסכימו לפרסום", count: stats.consentCount },
              { key: "approved", label: "מאושרות", count: stats.approvedCount },
            ]}
            value={filter}
            onChange={setFilter}
          />

          {visible.length === 0 ? (
            <EmptyState title="אין תשובות בסינון הזה" />
          ) : (
            <div className="space-y-3">
              {visible.map((r) => (
                <article key={r.id} className="space-y-2 rounded-3xl border border-primary/10 bg-card p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span>{r.name || "ללא שם"}</span>
                      {r.rating ? <Stars value={r.rating} /> : null}
                      {r.consent && <span className="rounded-full bg-forest/10 px-2 py-0.5 text-xs text-forest">הסכימה לפרסום</span>}
                      <span className="font-normal text-muted-foreground">· {fullHebrewDate(r.createdAt)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm("למחוק את חוות הדעת הזו?")) remove.mutate(r.id);
                      }}
                      aria-label="מחיקה"
                      className="rounded-lg p-1.5 text-muted-foreground hover:bg-primary/5"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                  <Line label="הרגיש טוב" value={join(r.liked, r.likedText)} />
                  <Line label="היה חסר" value={join(r.missing, r.missingText)} />
                  <Line label="תוסף שהיה משדרג" value={join(r.addons, r.addonOther, "אחר")} />
                  <Line label="המחיר" value={r.price ? PRICE_LABEL[r.price] : null} />
                  <Line label="מחיר שהיה מרגיש נכון" value={r.priceTarget} />
                  <Line label="איך הגיעו" value={r.found ? `${FOUND_LABEL[r.found] ?? r.found}${r.foundOther ? `: ${r.foundOther}` : ""}` : null} />
                  <Line label="הערה" value={r.comment} />
                  <div className="flex items-center gap-3 border-t border-primary/10 pt-3 text-sm">
                    <Switch
                      checked={r.approved}
                      disabled={!r.consent || approve.isPending}
                      onCheckedChange={(v) => approve.mutate({ id: r.id, approved: v })}
                      aria-label="מאושר לפרסום"
                    />
                    <span className={r.consent ? "" : "text-muted-foreground"}>
                      {r.consent ? "מאושר לפרסום" : "אי אפשר לאשר: לא ניתנה הסכמה לפרסום"}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
