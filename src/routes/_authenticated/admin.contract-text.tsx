import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FileText, RotateCcw, Save, Info, Lock } from "lucide-react";
import { getContractTextForAdmin, saveContractText } from "@/lib/contract-text.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AdminPageHeader, AdminCard, AdminChips, EmptyState } from "@/components/admin/AdminUI";
import { heError } from "@/lib/he-errors";

export const Route = createFileRoute("/_authenticated/admin/contract-text")({
  component: ContractTextAdmin,
});

const KINDS = [
  { id: "outdoor", label: "צילומי חוץ" },
  { id: "photo", label: "צילום כללי" },
] as const;

function ContractTextAdmin() {
  const qc = useQueryClient();
  const getFn = useServerFn(getContractTextForAdmin);
  const saveFn = useServerFn(saveContractText);
  const [kind, setKind] = useState<"outdoor" | "photo">("outdoor");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ["admin-contract-text", kind],
    queryFn: () => getFn({ data: { kind } }),
  });

  useEffect(() => {
    if (query.data) setDrafts(Object.fromEntries(query.data.sections.map((s) => [s.title, s.text])));
  }, [query.data]);

  const changed = (query.data?.sections ?? []).some((s) => !s.locked && (drafts[s.title] ?? s.text).trim() !== s.text.trim());

  const save = async () => {
    setSaving(true);
    try {
      const res = await saveFn({ data: { kind, texts: drafts } });
      toast.success(res.changed ? "נשמר — יחול על חוזים שיישלחו מעכשיו" : "הכול חזר לנוסח המקורי");
      await qc.invalidateQueries({ queryKey: ["admin-contract-text", kind] });
    } catch (e: any) {
      toast.error(heError(e, "השמירה נכשלה"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div dir="rtl" className="max-w-3xl space-y-5">
      <AdminPageHeader
        icon={FileText}
        eyebrow="מלל ומסמכים"
        title="נוסח חוזים — צילומי חוץ וצילום כללי"
        description="עריכה קבועה של הסעיפים. כל פסקה בשורה נפרדת."
      />

      <AdminChips
        items={KINDS.map((k) => ({ key: k.id, label: k.label }))}
        value={kind}
        onChange={(k) => setKind(k)}
      />

      <div className="flex items-start gap-3 rounded-3xl border border-primary/10 bg-cream/60 p-4 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
        <p className="min-w-0">
          השינוי חל על חוזים שיישלחו מעכשיו ועל לקוחות שעוד לא קיבלו חוזה. חוזה שכבר נשלח נשאר כפי שנשלח. סעיפים שמתמלאים אוטומטית מפרטי הלקוחה (תאריך, חבילה, מקדמה) אינם ניתנים לעריכה כאן. לשינוי ללקוחה אחת בלבד, יש להשתמש בעריכה החד-פעמית בתצוגה המקדימה של החוזה בכרטיס שלה.
        </p>
      </div>

      {query.isLoading ? (
        <p className="text-sm text-muted-foreground">טוען…</p>
      ) : (query.data?.sections ?? []).length === 0 ? (
        <EmptyState icon={FileText} title="אין סעיפים להצגה" text="לא נמצאו סעיפי חוזה לסוג הצילום שנבחר." />
      ) : (
        <div className="space-y-4">
          {(query.data?.sections ?? []).map((s) => {
            const edited = (drafts[s.title] ?? s.text).trim() !== s.defaultText.trim();
            return (
              <AdminCard
                key={s.title}
                title={
                  <>
                    {s.title}
                    {edited && (
                      <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 align-middle font-sans text-xs text-amber-700">
                        נערך
                      </span>
                    )}
                  </>
                }
                actions={
                  !s.locked && edited ? (
                    <button
                      type="button"
                      onClick={() => setDrafts((d) => ({ ...d, [s.title]: s.defaultText }))}
                      className="inline-flex items-center gap-1 rounded-full border border-primary/10 px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-cream hover:text-primary"
                    >
                      <RotateCcw className="h-3 w-3" /> החזרה לנוסח המקורי
                    </button>
                  ) : undefined
                }
              >
                <div className="space-y-2">
                  <Textarea
                    value={drafts[s.title] ?? s.text}
                    disabled={s.locked}
                    onChange={(e) => setDrafts((d) => ({ ...d, [s.title]: e.target.value }))}
                    rows={Math.min(10, Math.max(2, (drafts[s.title] ?? s.text).split("\n").length + 1))}
                    className="text-base leading-relaxed sm:text-sm"
                    dir="rtl"
                  />
                  {s.locked && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Lock className="h-3 w-3 shrink-0" /> מתמלא אוטומטית מפרטי הלקוחה, לא ניתן לעריכה.
                    </p>
                  )}
                </div>
              </AdminCard>
            );
          })}
          <div className="sticky bottom-2 flex justify-end">
            <Button onClick={save} disabled={saving || !changed} className="gap-1.5 rounded-full shadow">
              <Save className="h-4 w-4" /> שמירת השינויים
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
