import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Disc3, Loader2, Info, Play, Snowflake, Power } from "lucide-react";
import { supabase as supabaseTyped } from "@/integrations/supabase/client";
import { heError } from "@/lib/he-errors";
import { AdminPageHeader, AdminCard, StatTile } from "@/components/admin/AdminUI";

export const Route = createFileRoute("/_authenticated/admin/prize-wheel")({
  component: AdminPrizeWheelPage,
});

// app_settings is a new table — cast until the generated Database type
// (types.ts) picks it up on next generation.
const supabase = supabaseTyped as any;

const SETTING_KEY = "prize_wheel_enabled";

async function fetchEnabled(): Promise<boolean> {
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", SETTING_KEY)
    .maybeSingle();
  // Fails closed (disabled) if the row is missing — same default the
  // customer-facing check (isWheelEnabled in wheel.functions.ts) uses.
  return data?.value === "true";
}

function AdminPrizeWheelPage() {
  const qc = useQueryClient();
  const current = useQuery({ queryKey: ["prize-wheel-setting"], queryFn: fetchEnabled });
  const [busy, setBusy] = useState(false);

  const setEnabled = async (enabled: boolean) => {
    setBusy(true);
    try {
      const { error } = await supabase
        .from("app_settings")
        .upsert(
          { key: SETTING_KEY, value: enabled ? "true" : "false", updated_at: new Date().toISOString() },
          { onConflict: "key" },
        );
      if (error) throw error;
      toast.success(enabled ? "גלגל המתנות הופעל" : "גלגל המתנות הוקפא");
      qc.invalidateQueries({ queryKey: ["prize-wheel-setting"] });
    } catch (e) {
      toast.error(heError(e));
    } finally {
      setBusy(false);
    }
  };

  const enabled = current.data ?? false;

  return (
    <div dir="rtl" className="mx-auto max-w-3xl space-y-5">
      <AdminPageHeader
        icon={Disc3}
        eyebrow="הגדרות"
        title="גלגל המתנות"
        description="הפעלה או הקפאה של גלגל המתנות לכל הלקוחות בבת אחת."
      />

      <AdminCard title="מצב הגלגל" icon={Power} description="לחיצה אחת משנה את המצב מיד">
        {current.isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin" /> טוען...
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <StatTile
                label="סטטוס"
                value={enabled ? "מופעל" : "מוקפא"}
                tone={enabled ? "good" : "bad"}
                icon={Disc3}
              />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                onClick={() => setEnabled(true)}
                disabled={busy || enabled}
                className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border text-base font-medium transition-colors disabled:opacity-60 sm:text-sm ${
                  enabled ? "border-primary bg-primary/5 text-primary" : "border-primary/10 hover:bg-muted"
                }`}
              >
                <Play className="h-4 w-4" /> הפעלה
              </button>
              <button
                onClick={() => setEnabled(false)}
                disabled={busy || !enabled}
                className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border text-base font-medium transition-colors disabled:opacity-60 sm:text-sm ${
                  !enabled ? "border-destructive bg-destructive/5 text-destructive" : "border-primary/10 hover:bg-muted"
                }`}
              >
                <Snowflake className="h-4 w-4" /> הקפאה
              </button>
            </div>
          </div>
        )}
      </AdminCard>

      <AdminCard title="מי רואה את הגלגל" icon={Info}>
        <p className="text-sm leading-relaxed text-muted-foreground">
          הגלגל מוצג לכל הזמנת סטודיו של 3 שעות ומעלה (או כל שירות צילום עם מיכל, בכל אורך), בעמוד
          אישור התשלום של הלקוחה. מתג זה מפעיל/מקפיא את הגלגל לכולן בבת אחת — אין צורך לשנות את כלל
          הזכאות עצמו. לקוחה שכבר זכתה בפרס לפני ההקפאה עדיין תראה את הפרס שלה.
        </p>
      </AdminCard>
    </div>
  );
}
