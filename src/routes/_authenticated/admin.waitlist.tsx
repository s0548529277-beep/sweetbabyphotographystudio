import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BellRing, CheckCheck, Clock3 } from "lucide-react";
import { AdminPageHeader, AdminCard, StatTile, EmptyState } from "@/components/admin/AdminUI";

export const Route = createFileRoute("/_authenticated/admin/waitlist")({
  component: WaitlistAdmin,
});

type Entry = {
  id: string;
  session_date: string;
  full_name: string;
  phone: string;
  email: string | null;
  notes: string | null;
  notified_at: string | null;
  created_at: string;
};

function WaitlistAdmin() {
  const entries = useQuery({
    queryKey: ["admin-waitlist-entries"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("waitlist_entries" as never)
        .select("*")
        .order("notified_at", { ascending: true, nullsFirst: true })
        .order("session_date", { ascending: true })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as Entry[];
    },
  });

  const pending = (entries.data ?? []).filter((e) => !e.notified_at);
  const notified = (entries.data ?? []).filter((e) => e.notified_at);

  const headRow = "p-3 font-medium whitespace-nowrap";

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={BellRing}
        title="רשימת המתנה"
        description="מי שביקשה שנודיע לה כשתאריך תפוס בסטודיו יתפנה — ההודעה נשלחת אוטומטית במייל ברגע שהזמנה בתאריך הזה מתבטלת."
      />

      <div className="grid gap-3 grid-cols-2">
        <StatTile icon={Clock3} label="ממתינות להודעה" value={pending.length} tone={pending.length > 0 ? "warn" : "default"} />
        <StatTile icon={CheckCheck} label="נשלחה להן הודעה" value={notified.length} tone="good" />
      </div>

      {entries.isLoading ? (
        <div className="py-10 text-center text-sm text-muted-foreground">טוענת…</div>
      ) : (entries.data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={BellRing}
          title="אין עדיין רשומות"
          text="כשמישהי תבקש להתעדכן על תאריך תפוס, היא תופיע כאן."
        />
      ) : (
        <AdminCard title="מי ממתינה לתאריך" description="הממתינות מופיעות למעלה, ומי שכבר קיבלה הודעה מופיעה מעומעמת למטה.">
          <div className="-mx-1 overflow-x-auto rounded-2xl border border-primary/10">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-cream/60 text-right">
                <tr>
                  <th className={headRow}>תאריך מבוקש</th>
                  <th className={headRow}>שם</th>
                  <th className={headRow}>טלפון</th>
                  <th className={headRow}>אימייל</th>
                  <th className={headRow}>נרשמה</th>
                  <th className={headRow}>סטטוס</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((e) => (
                  <tr key={e.id} className="border-t border-primary/5">
                    <td className="p-3 font-medium text-primary whitespace-nowrap">{new Date(`${e.session_date}T00:00:00`).toLocaleDateString("he-IL")}</td>
                    <td className="p-3">{e.full_name}</td>
                    <td className="p-3 whitespace-nowrap" dir="ltr">{e.phone}</td>
                    <td className="p-3" dir="ltr">{e.email ?? "—"}</td>
                    <td className="p-3 text-forest/70 whitespace-nowrap">{new Date(e.created_at).toLocaleDateString("he-IL")}</td>
                    <td className="p-3"><span className="whitespace-nowrap text-xs rounded-full bg-peach/40 px-2.5 py-1">ממתינה</span></td>
                  </tr>
                ))}
                {notified.map((e) => (
                  <tr key={e.id} className="border-t border-primary/5 opacity-50">
                    <td className="p-3 whitespace-nowrap">{new Date(`${e.session_date}T00:00:00`).toLocaleDateString("he-IL")}</td>
                    <td className="p-3">{e.full_name}</td>
                    <td className="p-3 whitespace-nowrap" dir="ltr">{e.phone}</td>
                    <td className="p-3" dir="ltr">{e.email ?? "—"}</td>
                    <td className="p-3 text-forest/70 whitespace-nowrap">{new Date(e.created_at).toLocaleDateString("he-IL")}</td>
                    <td className="p-3"><span className="whitespace-nowrap text-xs rounded-full bg-cream px-2.5 py-1">נשלחה הודעה</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminCard>
      )}
    </div>
  );
}
