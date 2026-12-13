import { useState } from "react";
import { Check, Loader2, Mail } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { emailWhatsAppFileToOwner } from "@/lib/admin-whatsapp.functions";
import { hebrewSendError } from "@/lib/whatsapp-errors";

/**
 * A small "שליחה למייל" button under a file (photo / video / voice note / document) in the WhatsApp conversation.
 * One tap and the site mails the file to the owner as an attachment (server function `emailWhatsAppFileToOwner`).
 * The button stays after sending so the file can be mailed again.
 */
export function WhatsAppEmailFileButton({ messageId }: { messageId: string }) {
  const send = useServerFn(emailWhatsAppFileToOwner);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  async function go() {
    if (state === "sending") return;
    setState("sending");
    try {
      const res = await send({ data: { id: messageId } });
      setState("sent");
      toast.success(`הקובץ נשלח למייל (${res.sizeText})`);
    } catch (e) {
      setState("idle");
      toast.error(hebrewSendError(e, "שליחת הקובץ למייל נכשלה"));
    }
  }

  return (
    <button
      type="button"
      onClick={go}
      disabled={state === "sending"}
      aria-label="שליחת הקובץ למייל"
      title="שליחת הקובץ למייל שלי"
      className="mb-1 inline-flex items-center gap-1 rounded-full border border-current/20 bg-white/50 px-2.5 py-1 text-[11px] font-medium opacity-80 hover:opacity-100 disabled:opacity-60"
    >
      {state === "sending" ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : state === "sent" ? (
        <Check className="h-3 w-3" />
      ) : (
        <Mail className="h-3 w-3" />
      )}
      {state === "sending" ? "שולחת…" : state === "sent" ? "נשלח למייל ✓" : "שליחה למייל"}
    </button>
  );
}
