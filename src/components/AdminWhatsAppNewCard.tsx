// "הודעות חדשות" — the admin home card with the newest WhatsApp conversations: who wrote, what, when, and whether somebody
// already answered (the bot or Michal) or she is still waiting. Shown in the photographer palette (kind-michal), switchable
// in /admin/options ("admin_whatsapp_card"). A click opens that conversation in /admin/whatsapp.
import { Link } from "@tanstack/react-router";
import { AlertCircle, Bot, Clock, MessageSquare, PenLine } from "lucide-react";
import { AdminCard, EmptyState } from "@/components/admin/AdminUI";
import { useWhatsAppInbox } from "@/lib/use-whatsapp-inbox";
import type { InboxItem } from "@/lib/whatsapp-inbox";

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "עכשיו";
  if (mins < 60) return `לפני ${mins} ד׳`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `לפני ${hours} שעות`;
  return new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" });
}

function StateTag({ item }: { item: InboxItem }) {
  if (item.failed)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] text-red-800">
        <AlertCircle className="h-3 w-3" /> לא נשלחה
      </span>
    );
  if (item.state === "waiting")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-900">
        <Clock className="h-3 w-3" /> ממתינה לתשובה
      </span>
    );
  if (item.state === "bot")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">
        <Bot className="h-3 w-3" /> הבוט ענה
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-900">
      <PenLine className="h-3 w-3" /> ענית
    </span>
  );
}

export function AdminWhatsAppNewCard() {
  const q = useWhatsAppInbox();
  const data = q.data;
  const waiting = data?.waiting ?? 0;
  return (
    <div className="kind-michal">
      <AdminCard
        title={
          <span className="inline-flex items-center gap-2">
            הודעות חדשות
            {waiting > 0 && (
              <span className="min-w-[22px] rounded-full bg-destructive px-1.5 text-center text-xs font-semibold leading-[22px] text-destructive-foreground">
                {waiting}
              </span>
            )}
          </span>
        }
        description="וואטסאפ מלקוחות ב־3 הימים האחרונים. קודם מי שמחכה לתשובה."
        icon={MessageSquare}
        actions={
          <Link to="/admin/whatsapp" className="rounded-full bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90">
            לכל השיחות
          </Link>
        }
      >
        {q.isLoading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">טוענת…</p>
        ) : !data || data.items.length === 0 ? (
          <EmptyState title="אין הודעות חדשות" text="כשלקוחה תכתוב בוואטסאפ, ההודעה תופיע כאן." icon={MessageSquare} />
        ) : (
          <ul className="divide-y divide-border">
            {data.items.map((item) => (
              <li key={item.phone}>
                <Link
                  to="/admin/whatsapp"
                  search={{ phone: item.phone } as never}
                  className="-mx-2 flex items-start gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-cream/60"
                >
                  <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream text-sm font-medium text-primary">
                    {(item.name.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="min-w-0 break-words text-sm font-medium [overflow-wrap:anywhere]" dir="auto">
                        {item.name}
                        {item.hasName && (
                          <span dir="ltr" className="mx-1.5 inline-block whitespace-nowrap text-[11px] font-normal text-muted-foreground">
                            {item.phoneLabel}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{ago(item.at)}</span>
                    </span>
                    {/* the whole text, wrapped: nothing is cut off (owner, 2026-12-09) */}
                    <span className="mt-0.5 block whitespace-pre-line break-words text-xs text-muted-foreground [overflow-wrap:anywhere]" dir="auto">
                      {item.preview || "—"}
                    </span>
                    <span className="mt-1.5 block">
                      <StateTag item={item} />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>
    </div>
  );
}
