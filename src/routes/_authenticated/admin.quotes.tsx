import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Send, Printer, FileText, Eye } from "lucide-react";
import { heError } from "@/lib/he-errors";
import { AdminPageHeader, AdminCard, EmptyState } from "@/components/admin/AdminUI";
import { listQuoteTemplates, previewQuote, sendQuote } from "@/lib/quotes.functions";

export const Route = createFileRoute("/_authenticated/admin/quotes")({
  component: QuotesAdmin,
});

function QuotesAdmin() {
  const listFn = useServerFn(listQuoteTemplates);
  const previewFn = useServerFn(previewQuote);
  const sendFn = useServerFn(sendQuote);
  const templates = useQuery({ queryKey: ["quote-templates"], queryFn: () => listFn() });
  const [templateId, setTemplateId] = useState("mini");
  const [clientName, setClientName] = useState("");
  const [to, setTo] = useState("");
  const [sending, setSending] = useState(false);
  const preview = useQuery({
    queryKey: ["quote-preview", templateId, clientName],
    queryFn: () => previewFn({ data: { templateId, clientName } }),
  });

  const send = async () => {
    if (!to.trim()) return toast.error("נא למלא כתובת מייל");
    if (!window.confirm(`לשלוח את הצעת המחיר אל ${to.trim()}?`)) return;
    setSending(true);
    try {
      await sendFn({ data: { templateId, clientName, to: to.trim() } });
      toast.success("ההצעה נשלחה");
    } catch (e) {
      toast.error(heError(e));
    } finally {
      setSending(false);
    }
  };

  const print = () => {
    const w = window.open("", "_blank");
    if (!w || !preview.data) return;
    w.document.write(preview.data.html);
    w.document.close();
    w.focus();
    w.print();
  };

  return (
    <div className="space-y-5" dir="rtl">
      <AdminPageHeader
        icon={FileText}
        eyebrow="מסמכים ללקוחות"
        title="הצעות מחיר"
        description='הצעת מחיר מעוצבת עם הלוגו שלך. נשלחת רק כשאת לוחצת "שליחה" — שום דבר לא יוצא אוטומטית.'
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_1fr]">
        <AdminCard title="פרטי ההצעה" description="בחרי תבנית ומלאי את פרטי הלקוחה" icon={FileText} className="min-w-0 self-start">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>תבנית</Label>
              <select
                className="w-full rounded-xl border border-primary/10 bg-background px-3 py-2.5 text-base sm:text-sm"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                {(templates.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>שם הלקוחה (לא חובה)</Label>
              <Input className="text-base sm:text-sm" value={clientName} onChange={(e) => setClientName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>מייל הלקוחה</Label>
              <Input className="text-base sm:text-sm" type="email" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2 border-t border-primary/10 pt-4">
              <Button onClick={send} disabled={sending}>
                <Send className="ml-1 h-4 w-4" /> שליחה
              </Button>
              <Button variant="outline" onClick={print} disabled={!preview.data}>
                <Printer className="ml-1 h-4 w-4" /> הדפסה / PDF
              </Button>
            </div>
          </div>
        </AdminCard>
        <AdminCard title="תצוגה מקדימה" description="כך ההצעה תיראה אצל הלקוחה" icon={Eye} className="min-w-0 overflow-hidden">
          {preview.data ? (
            <div className="overflow-hidden rounded-2xl border border-primary/10 bg-background">
              <iframe title="תצוגה מקדימה" srcDoc={preview.data.html} className="h-[820px] w-full" />
            </div>
          ) : preview.isError ? (
            <EmptyState icon={FileText} title="טעינת התצוגה נכשלה" text="נסי לרענן את הדף או לבחור תבנית אחרת." />
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">טוען…</p>
          )}
        </AdminCard>
      </div>
    </div>
  );
}
