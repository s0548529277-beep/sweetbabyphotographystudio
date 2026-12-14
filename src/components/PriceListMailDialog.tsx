import { useEffect, useState } from "react";
import { Check, Loader2, Mail } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { sendPriceListMail } from "@/lib/price-list-mail.functions";
import { PRICE_LIST_LABELS, PRICE_LIST_TEMPLATE_IDS, type PriceListTemplateId } from "@/lib/price-list-templates";
import { isQuietForMail } from "@/lib/mail-quiet-hours";
import { heError } from "@/lib/he-errors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * "שליחת מחירון במייל" — one click: type only an e-mail address (a name is optional), press the price list you want, and the
 * site mails the designed price list from Michal's mailbox (same design, photos and signature as the drafts).
 * Every message on this screen is Hebrew.
 */
export function PriceListMailDialog({
  open,
  onOpenChange,
  defaultEmail = "",
  defaultName = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultEmail?: string;
  defaultName?: string;
}) {
  const send = useServerFn(sendPriceListMail);
  const [email, setEmail] = useState(defaultEmail);
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState<PriceListTemplateId | null>(null);
  const [sent, setSent] = useState<Partial<Record<PriceListTemplateId, string>>>({});

  // A fresh open starts from what the caller knows (the open chat's address / name), and forgets the previous sends.
  useEffect(() => {
    if (open) {
      setEmail(defaultEmail);
      setName(defaultName);
      setSent({});
      setBusy(null);
    }
  }, [open, defaultEmail, defaultName]);

  const address = email.trim().toLowerCase();
  const valid = EMAIL_RE.test(address);

  async function go(template: PriceListTemplateId) {
    if (busy) return;
    if (!valid) {
      toast.error("יש להקליד כתובת מייל תקינה");
      return;
    }
    // No mail around Shabbat / holidays by default (the site's rule); sending by hand stays possible after a question.
    if (isQuietForMail() && !window.confirm("זה הזמן של שבת / חג — לשלוח בכל זאת?")) return;
    setBusy(template);
    try {
      const res = await send({ data: { template, to: address, name: name.trim() || undefined } });
      setSent((s) => ({ ...s, [template]: res.to }));
      toast.success(`${res.label} נשלח ל-${res.to}`);
    } catch (e) {
      toast.error(heError(e, "שליחת המחירון נכשלה — נסי שוב בעוד רגע"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" dir="rtl">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" /> שליחת מחירון במייל
          </DialogTitle>
          <DialogDescription>מקלידים כתובת מייל ולוחצים על המחירון הרצוי — הוא נשלח מיד, מעוצב, עם התמונות והחתימה שלך.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label htmlFor="pl-email" className="mb-1 block text-xs font-medium">
              כתובת מייל
            </label>
            <Input
              id="pl-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoFocus
              dir="ltr"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="text-base"
            />
          </div>
          <div>
            <label htmlFor="pl-name" className="mb-1 block text-xs font-medium">
              שם (לא חובה — יופיע בפתיחה "היי …")
            </label>
            <Input id="pl-name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="text-base" />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {PRICE_LIST_TEMPLATE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                disabled={!!busy || !valid}
                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl border bg-white px-3 py-2 text-sm font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="flex items-center gap-1.5">
                  {busy === id ? <Loader2 className="h-4 w-4 animate-spin" /> : sent[id] ? <Check className="h-4 w-4 text-emerald-600" /> : null}
                  {PRICE_LIST_LABELS[id]}
                </span>
                {sent[id] && <span className="text-[11px] font-normal text-emerald-700">נשלח ✓</span>}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">הלחיצה שולחת מיד ללקוחה. המייל נשמר גם בתיקיית "נשלחו" שלך.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
