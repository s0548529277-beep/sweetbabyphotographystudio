import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mail } from "lucide-react";
import { listMailChats } from "@/lib/admin-mailchat.functions";
import type { MailConversation } from "@/lib/mailchat";
import { ColorHeart } from "@/components/Heart";
import { AdminCard, AdminChips, EmptyState } from "@/components/admin/AdminUI";

// Main admin page mail panel (owner, 2026-11-27): replaces "הזמנות אחרונות" and the system-notices box.
// Owner, 2026-11-29: studio customers and photography customers are two separate rows (sections),
// BOTH open at once, each with its own filters and "load 10 more". Chats answered 14+ days ago are hidden.
const HIDE_ANSWERED_MS = 14 * 86400000;
type Box = "studio" | "photo";
type Filter = "all" | "unread" | "waiting";

function ago(ts: number): string {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (m < 60) return `לפני ${m} דק׳`;
  const h = Math.round(m / 60);
  if (h < 24) return `לפני ${h} שעות`;
  return new Date(ts).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" });
}

function MailSection({ box, title, heart }: { box: Box; title: string; heart: "bot" | "michal" }) {
  const fetchChats = useServerFn(listMailChats);
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(10);

  const chats = useQuery({
    queryKey: ["admin-home-mail", box, shown],
    queryFn: () => fetchChats({ data: { box, limit: shown * 3 + 10 } }),
    refetchInterval: 30000,
    placeholderData: keepPreviousData,
  });

  const all: MailConversation[] = ((chats.data?.conversations ?? []) as MailConversation[])
    .filter((c) => (c.lastFromMe ? Date.now() - c.lastDate < HIDE_ANSWERED_MS : true))
    .sort((a, b) => b.lastDate - a.lastDate);
  const counts = {
    unread: all.filter((c) => c.unread).length,
    waiting: all.filter((c) => !c.lastFromMe || c.hasDraft).length,
  };
  const list = all.filter((c) =>
    filter === "unread" ? c.unread : filter === "waiting" ? !c.lastFromMe || c.hasDraft : true,
  );
  const rows = list.slice(0, shown);
  const more = list.length > shown || !!chats.data?.hasMore;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 className="flex items-center gap-2 font-display text-lg text-primary">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-primary/10">
            <ColorHeart kind={heart} />
          </span>
          {title}
        </h3>
        <AdminChips
          items={[
            { key: "unread" as Filter, label: "לא נקראו", count: counts.unread || undefined },
            { key: "waiting" as Filter, label: "ממתינות לי", count: counts.waiting || undefined },
          ]}
          value={filter}
          onChange={(f) => { setFilter(filter === f ? "all" : f); setShown(10); }}
        />
      </div>

      {chats.isLoading ? (
        <div className="text-muted-foreground text-sm py-8 text-center">טוען מיילים…</div>
      ) : chats.error ? (
        <div className="rounded-2xl bg-amber-50 px-4 py-5 text-center text-sm text-amber-700">Gmail לא הגיב כרגע, מנסה שוב בעוד רגע.</div>
      ) : chats.data && !chats.data.connected ? (
        <EmptyState icon={Mail} title="חשבון Gmail לא מחובר." />
      ) : rows.length === 0 ? (
        <EmptyState icon={Mail} title="אין מיילים להצגה." />
      ) : (
        <div className="space-y-1.5">
          {rows.map((c) => (
            <Link
              key={c.key}
              to="/admin/mail-chat"
              className="flex items-center gap-3 rounded-2xl border border-primary/5 px-3 py-2.5 transition-colors hover:border-primary/15 hover:bg-cream/50"
            >
              <div className="h-9 w-9 rounded-full bg-peach text-primary flex items-center justify-center shrink-0 text-sm font-medium">
                {(c.title || "?").trim().charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <div className={`truncate ${c.unread ? "font-semibold text-primary" : "text-primary"}`}>{c.title}</div>
                <div className="text-xs text-muted-foreground truncate">
                  {c.lastFromMe ? "את: " : ""}{c.snippet}
                </div>
              </div>
              <div className="text-xs text-muted-foreground shrink-0 text-left">
                <div>{ago(c.lastDate)}</div>
                {c.hasDraft && <div className="text-forest">טיוטה מוכנה</div>}
              </div>
              {c.unread && <div className="h-2 w-2 rounded-full bg-destructive shrink-0" />}
            </Link>
          ))}
        </div>
      )}

      {more && !chats.isLoading && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setShown((n) => n + 10)}
            className="text-sm text-forest hover:text-primary underline underline-offset-4"
            disabled={chats.isFetching}
          >
            {chats.isFetching ? "טוען…" : "טעינת עוד 10"}
          </button>
        </div>
      )}
    </section>
  );
}

export function AdminMailPanel() {
  return (
    <AdminCard
      title="מיילים"
      icon={Mail}
      actions={
        <Link to="/admin/mail-chat" className="text-xs text-forest hover:text-primary underline underline-offset-4">
          למסך המלא
        </Link>
      }
    >
      <div className="space-y-6">
        <MailSection box="studio" title="לקוחות סטודיו" heart="bot" />
        <div className="border-t border-primary/10" />
        <MailSection box="photo" title="לקוחות צילום" heart="michal" />
      </div>
    </AdminCard>
  );
}
