import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Cloud, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { AdminPageHeader, AdminCard } from "@/components/admin/AdminUI";
import { getBackupConfigStatus, runManualBackup } from "@/lib/admin-backup.functions";
import { heError } from "@/lib/he-errors";

export const Route = createFileRoute("/_authenticated/admin/backup")({
  component: BackupAdmin,
});

function BackupAdmin() {
  const qc = useQueryClient();
  const fetchStatus = useServerFn(getBackupConfigStatus);
  const doBackup = useServerFn(runManualBackup);
  const status = useQuery({ queryKey: ["backup-status"], queryFn: () => fetchStatus({}) });
  const [running, setRunning] = useState(false);

  const runNow = async () => {
    setRunning(true);
    try {
      const res = await doBackup({});
      if (res.ok) {
        toast.success(`הגיבוי הסתיים — ${res.filesUploaded.length} קבצים הועלו ל-Drive`);
      } else {
        toast.error(res.error ?? "הגיבוי נכשל");
      }
      qc.invalidateQueries({ queryKey: ["backup-status"] });
    } catch (e: any) {
      toast.error(heError(e, "הגיבוי נכשל"));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-5">
      <AdminPageHeader
        icon={Cloud}
        eyebrow="בטיחות הנתונים"
        title="גיבוי נתונים"
        description='גיבוי יומי אוטומטי (וגם ידני בלחיצה) של נתוני לקוחות, יתרות, הזמנות, הוצאות והכנסות — ל-Google Drive, כקבצי אקסל נפרדים לפי יום בתיקייה "Sweetbaby - גיבוי נתונים".'
      />

      {status.data && !status.data.configured && (
        <div className="flex items-start gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-700">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <p className="font-semibold">Google Drive עדיין לא מחובר</p>
            <p>
              כדי להפעיל, חברי את Google Drive דרך הגדרות הפרויקט ← Connectors ← Google Drive. זה חיבור
              נפרד מג'ימייל — חיבור ג'ימייל לבדו לא מספיק. לאחר החיבור, הגיבוי יתחיל לעבוד בלי הגדרות
              נוספות.
            </p>
          </div>
        </div>
      )}

      <AdminCard title="גיבוי ידני" description="אפשר להריץ גיבוי עכשיו, בלי לחכות לגיבוי היומי" icon={Cloud}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium tracking-wide text-forest/80">גיבוי אחרון</p>
              <p className="text-sm text-foreground">
                {status.data?.lastBackupAt ? new Date(status.data.lastBackupAt).toLocaleString("he-IL") : "עדיין לא בוצע גיבוי"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={runNow}
            disabled={running || !status.data?.configured}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-sm disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cloud className="h-4 w-4" />}
            {running ? "מגבה…" : "גיבוי עכשיו"}
          </button>
        </div>
      </AdminCard>
    </div>
  );
}
