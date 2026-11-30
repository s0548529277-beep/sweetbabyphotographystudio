// In-house site analytics — traffic source, session duration, per-page
// click counts, and a gallery of visitor-made collages. Built as a
// Supabase-backed alternative to a real Google Analytics 4 integration
// (which would need the owner to create her own GA4 property and grant a
// service account API access) — see analytics.functions.ts's own doc
// comment and the migration that created these tables for why.
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getAnalyticsSummary, type TrafficSourceRow, type TopPageRow, type ReferrerHostRow, type SessionDetailRow } from "@/lib/analytics.functions";
import { Users, Eye, MousePointerClick, Clock, ImageIcon, BarChart3, Share2, Hourglass, Table2, UserRoundCheck, AlertTriangle } from "lucide-react";
import { AdminPageHeader, AdminCard, StatTile, EmptyState, AdminChips } from "@/components/admin/AdminUI";

export const Route = createFileRoute("/_authenticated/admin/analytics")({
  component: AnalyticsAdmin,
});

const RANGE_OPTIONS = [
  { days: 7, label: "7 ימים" },
  { days: 30, label: "30 ימים" },
  { days: 90, label: "90 ימים" },
];

const SOURCE_LABELS: Record<string, string> = {
  google: "Google",
  meta: "פייסבוק / אינסטגרם",
  whatsapp: "וואטסאפ",
  bing: "Bing",
  internal: "ניווט פנימי באתר",
  direct: "כניסה ישירה (הקלדת כתובת)",
  other: "אתרים אחרים",
};

// Only the pages worth a friendly name — everything else falls back to the
// raw path, which is still perfectly readable (e.g. "/items/abc123").
const PAGE_LABELS: Record<string, string> = {
  "/": "עמוד הבית",
  "/rental-catalog": "קטלוג השכרת אביזרים",
  "/studio-rental": "השכרת סטודיו",
  "/studio-photography": "צילומים בסטודיו",
  "/collage-maker": "יצירת קולאז'",
  "/about": "אודות",
  "/contact": "צור קשר",
  "/booking": "הזמנת תור",
  "/cart": "עגלה",
  "/checkout": "תשלום",
  "/blog": "בלוג",
};

function friendlyPage(path: string): string {
  return PAGE_LABELS[path] ?? path;
}

function formatDuration(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} שנ׳`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes} דק׳ ${seconds ? `${seconds} שנ׳` : ""}`.trim();
}

/** Horizontal bar list — one consistent hue since every row is the same measure (count), not a set of identities that need telling apart by color. */
function BarList({ rows, labelOf, valueOf }: { rows: any[]; labelOf: (r: any) => string; valueOf: (r: any) => number }) {
  const max = Math.max(1, ...rows.map(valueOf));
  return (
    <div className="space-y-3">
      {rows.map((r, i) => {
        const value = valueOf(r);
        const pct = Math.max(4, Math.round((value / max) * 100));
        return (
          <div key={i}>
            <div className="mb-1 flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 break-words text-foreground">{labelOf(r)}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{value}</span>
            </div>
            <div className="h-2.5 rounded-full bg-cream overflow-hidden">
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AnalyticsAdmin() {
  const [days, setDays] = useState(30);
  const fetchSummary = useServerFn(getAnalyticsSummary);
  const q = useQuery({
    queryKey: ["admin-analytics", days],
    queryFn: () => fetchSummary({ data: { days } }),
    refetchInterval: 60_000,
    // Default retry (3 attempts, growing backoff) can make a real failure
    // look "stuck" on a loading spinner for up to a minute before the
    // actual error message ever shows — fail fast instead, straight to the
    // (now-detailed) error state below.
    retry: 1,
  });

  const data = q.data;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={BarChart3}
        eyebrow="נתוני האתר"
        title="אנליטיקס — נתוני שימוש באתר"
        description="מאיפה נכנסים, כמה זמן נשארים, מה הכי מקליקים, ואילו קולאז'ים יצרו — נאסף ונשמר אצלנו, בלי חשבון גוגל."
        actions={
          <AdminChips
            items={RANGE_OPTIONS.map((o) => ({ key: String(o.days), label: o.label }))}
            value={String(days)}
            onChange={(k) => setDays(Number(k))}
          />
        }
      />

      {q.isLoading ? (
        <div className="py-10 text-center text-sm text-muted-foreground">טוען נתונים…</div>
      ) : !data ? (
        // Shows the real error message, not just a generic "failed" —
        // learned the hard way: this page shipped once already with a bare
        // "שגיאה בטעינת הנתונים" that gave no way to tell "the tables
        // don't exist yet" from "no admin role" from anything else short
        // of digging through server logs. If she reports this again, the
        // text itself now names the actual problem.
        <div className="rounded-3xl border border-destructive/20 bg-destructive/5 px-6 py-10 text-center text-sm text-destructive">
          <AlertTriangle className="mx-auto mb-2 h-6 w-6" />
          שגיאה בטעינת הנתונים{q.error instanceof Error ? `: ${q.error.message}` : ""}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={Users} label="כניסות (sessions)" value={data.totalSessions} />
            <StatTile icon={Eye} label="צפיות בעמודים" value={data.totalPageviews} />
            <StatTile icon={MousePointerClick} label="הקלקות" value={data.totalClicks} />
            <StatTile icon={Clock} label="משך שהייה ממוצע" value={data.avgSessionSeconds > 0 ? formatDuration(data.avgSessionSeconds) : "—"} />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <AdminCard
              title="מבקרים חדשים וחוזרים"
              description="רק מי שאישר/ה את באנר העוגיות נספר/ת כאן כמבקר/ת עם זיהוי קבוע. ביקורים בלי אישור מופיעים בנפרד."
              icon={UserRoundCheck}
            >
              {data.visitors.total === 0 ? (
                <EmptyState icon={UserRoundCheck} title="עדיין אין מספיק נתונים" />
              ) : (
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-2xl bg-cream/60 p-3">
                    <div className="font-display text-2xl text-primary">{data.visitors.new}</div>
                    <div className="mt-1 text-xs text-muted-foreground">חדשים</div>
                  </div>
                  <div className="rounded-2xl bg-cream/60 p-3">
                    <div className="font-display text-2xl text-primary">{data.visitors.returning}</div>
                    <div className="mt-1 text-xs text-muted-foreground">חוזרים</div>
                  </div>
                  <div className="rounded-2xl bg-cream/60 p-3">
                    <div className="font-display text-2xl text-primary">{data.visitors.withoutId}</div>
                    <div className="mt-1 text-xs text-muted-foreground">כניסות בלי אישור עוגיות</div>
                  </div>
                </div>
              )}
            </AdminCard>

            <AdminCard
              title="זמן שהייה ממוצע בעמוד"
              description="זמן פעיל בלבד (הלשונית פתוחה ובמסך), לעמודים שנמדדו לפחות פעמיים."
              icon={Hourglass}
            >
              {data.dwellByPage.length === 0 ? (
                <EmptyState icon={Hourglass} title="עדיין אין מספיק נתונים" />
              ) : (
                <ul className="divide-y divide-primary/5 text-sm">
                  {data.dwellByPage.map((r) => (
                    <li key={r.path} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2 first:pt-0 last:pb-0">
                      <span className="min-w-0 break-words">{friendlyPage(r.path)}</span>
                      <span className="whitespace-nowrap text-muted-foreground">
                        {formatDuration(r.avgSeconds)} · {r.views} צפיות
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </AdminCard>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <AdminCard title="מאיפה נכנסו אלי" icon={Share2}>
              {data.trafficSources.length === 0 ? (
                <EmptyState icon={Share2} title="עדיין אין מספיק נתונים" />
              ) : (
                <BarList
                  rows={data.trafficSources as TrafficSourceRow[]}
                  labelOf={(r) => SOURCE_LABELS[r.source] ?? r.source}
                  valueOf={(r) => r.sessions}
                />
              )}
              {data.otherReferrers.length > 0 && (
                <div className="mt-5 border-t border-primary/10 pt-4">
                  <div className="mb-3 text-xs text-muted-foreground">
                    פירוט "אתרים אחרים" — כל אתר שהפנה אלינו תנועה, לפי שם (כולל למשל אתר ספציפי שפרסמת בו)
                  </div>
                  <BarList
                    rows={data.otherReferrers as ReferrerHostRow[]}
                    labelOf={(r) => r.host}
                    valueOf={(r) => r.sessions}
                  />
                </div>
              )}
            </AdminCard>

            <AdminCard title="הקלקות בכל עמוד" icon={MousePointerClick}>
              {data.topPages.length === 0 ? (
                <EmptyState icon={MousePointerClick} title="עדיין אין מספיק נתונים" />
              ) : (
                <BarList
                  rows={(data.topPages as TopPageRow[]).slice(0, 10)}
                  labelOf={(r) => friendlyPage(r.path)}
                  valueOf={(r) => r.clicks}
                />
              )}
            </AdminCard>
          </div>

          <AdminCard
            title="כניסות בודדות (אנונימי)"
            icon={Table2}
            description="כל כניסה בנפרד — מאיפה הגיעה, לאיזה עמוד, כמה צפתה ולחצה. בלי שם או זהות — בדיוק כמו שאר הדף, רק לפי כניסה בודדת ולא מצטבר. כניסות מהחשבון שלך (מחוברת כאדמין) לא נספרות כלל, כדי שלא יבלבלו את התנועה האמיתית."
          >
            {data.recentSessions.length === 0 ? (
              <EmptyState icon={Table2} title="עדיין אין מספיק נתונים" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-primary/10 bg-cream/40 text-right text-xs text-muted-foreground">
                      <th className="px-2 py-2.5 font-medium">מתי</th>
                      <th className="px-2 py-2.5 font-medium">מאיפה</th>
                      <th className="px-2 py-2.5 font-medium">עמוד כניסה</th>
                      <th className="px-2 py-2.5 font-medium">צפיות</th>
                      <th className="px-2 py-2.5 font-medium">הקלקות</th>
                      <th className="px-2 py-2.5 font-medium">זמן שהייה</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.recentSessions as SessionDetailRow[]).map((s, i) => (
                      <tr key={i} className="border-b border-primary/5 last:border-0 hover:bg-cream/30">
                        <td className="px-2 py-2.5 whitespace-nowrap text-muted-foreground">
                          {new Date(s.firstSeen).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" })}
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap">
                          {SOURCE_LABELS[s.source] ?? s.source}
                          {s.referrerHost && <span className="text-muted-foreground"> · {s.referrerHost}</span>}
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap">{friendlyPage(s.entryPath)}</td>
                        <td className="px-2 py-2.5 tabular-nums">{s.pageviews}</td>
                        <td className="px-2 py-2.5 tabular-nums">{s.clicks}</td>
                        <td className="px-2 py-2.5 whitespace-nowrap text-muted-foreground">
                          {s.durationSeconds > 0 ? formatDuration(s.durationSeconds) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>

          <AdminCard title="קולאז'ים שאנשים יצרו" icon={ImageIcon}>
            {data.collages.length === 0 ? (
              <EmptyState icon={ImageIcon} title="עדיין לא נוצרו קולאז'ים בטווח הזה" />
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                {data.collages.map((c) => (
                  <a
                    key={c.id}
                    href={c.imageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="group block overflow-hidden rounded-2xl border border-primary/10 bg-cream/40 hover:shadow-[var(--shadow-card)] transition-shadow"
                  >
                    <div className="aspect-[3/4] bg-cream overflow-hidden">
                      <img src={c.imageUrl} alt={c.caption ?? "קולאז'"} className="w-full h-full object-cover group-hover:scale-105 transition-transform" loading="lazy" />
                    </div>
                    <div className="p-2 text-xs text-muted-foreground truncate">
                      {c.caption || "ללא כיתוב"} · {new Date(c.createdAt).toLocaleDateString("he-IL")}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </AdminCard>
        </>
      )}
    </div>
  );
}
