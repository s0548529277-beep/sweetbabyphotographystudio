import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { askEmailAssistant, sendAdminEmail } from "@/lib/email-assistant.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Inbox, Loader2, Send, Sparkles } from "lucide-react";
import { AdminPageHeader, AdminCard, EmptyState } from "@/components/admin/AdminUI";
import { heError } from "@/lib/he-errors";

export const Route = createFileRoute("/_authenticated/admin/email-assistant")({
  component: EmailAssistantAdmin,
});

type ChatTurn = { question: string; answer: string };

function EmailAssistantAdmin() {
  const runAsk = useServerFn(askEmailAssistant);
  const runSend = useServerFn(sendAdminEmail);

  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [chat, setChat] = useState<ChatTurn[]>([]);

  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const ask = async () => {
    const q = question.trim();
    if (!q) return;
    setAsking(true);
    setQuestion("");
    try {
      const res = await runAsk({ data: { question: q } });
      setChat((prev) => [...prev, { question: q, answer: res.answer }]);
    } catch (e: any) {
      toast.error(heError(e, "השאלה נכשלה"));
      setQuestion(q);
    } finally {
      setAsking(false);
    }
  };

  const send = async () => {
    if (!to.trim() || !subject.trim() || !body.trim()) return;
    setSending(true);
    try {
      await runSend({ data: { to: to.trim(), subject: subject.trim(), body: body.trim() } });
      toast.success("המייל נשלח בהצלחה");
      setTo("");
      setSubject("");
      setBody("");
    } catch (e: any) {
      toast.error(heError(e, "השליחה נכשלה"));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <AdminPageHeader
        icon={Inbox}
        title="בוט ניהול מייל"
        description="שליחת מייל מכתובת הסטודיו ושאלות על תיבת המייל המחוברת."
      />

      <p className="rounded-2xl bg-cream/50 px-4 py-3 text-sm text-forest/80">
        שולחת מייל מכתובת הסטודיו, ושואלת שאלות על מה שיש בתיבת המייל המחוברת — אותה יכולת זמינה גם בטלפון (המספרים המוכרים
        + קוד PIN).
      </p>

      {/* Send email */}
      <AdminCard title="שליחת מייל" icon={Send}>
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-xs text-muted-foreground">נמען (אימייל)</span>
            <Input type="email" dir="ltr" className="rounded-xl text-base" placeholder="נמען (אימייל)" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-muted-foreground">נושא</span>
            <Input className="rounded-xl text-base" placeholder="נושא" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-muted-foreground">תוכן המייל</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="תוכן המייל..."
              className="w-full min-h-[140px] rounded-xl border border-input bg-background px-3 py-2 text-base"
            />
          </label>
          <Button
            onClick={send}
            disabled={sending || !to.trim() || !subject.trim() || !body.trim()}
            className="w-full rounded-full sm:w-auto"
          >
            {sending ? <Loader2 className="h-4 w-4 ml-2 animate-spin" /> : <Send className="h-4 w-4 ml-2" />}
            שליחה
          </Button>
        </div>
      </AdminCard>

      {/* Ask about inbox */}
      <AdminCard title="שאלות על תיבת המייל" icon={Sparkles}>
        <div className="space-y-4">
          {chat.length > 0 && (
            <div className="space-y-4">
              {chat.map((turn, i) => (
                <div key={i} className="space-y-2">
                  <p className="w-fit max-w-full rounded-2xl bg-primary/10 px-4 py-2 text-sm font-medium text-primary">{turn.question}</p>
                  <p className="rounded-2xl border border-primary/10 bg-cream/40 px-4 py-3 text-sm text-foreground whitespace-pre-line">{turn.answer}</p>
                </div>
              ))}
            </div>
          )}
          {chat.length === 0 && (
            <EmptyState
              icon={Sparkles}
              title="עוד לא נשאלו שאלות"
              text='לדוגמה: "יש לי מיילים שלא נקראו?", "מה כתוב במייל האחרון מ...?", "תחפשי מיילים על תשלום".'
            />
          )}

          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !asking && ask()}
              placeholder="שאלי משהו על התיבה..."
              disabled={asking}
              className="min-w-0 flex-1 rounded-xl text-base"
            />
            <Button onClick={ask} disabled={asking || !question.trim()} className="rounded-full">
              {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : "שאל/י"}
            </Button>
          </div>
        </div>
      </AdminCard>
    </div>
  );
}
