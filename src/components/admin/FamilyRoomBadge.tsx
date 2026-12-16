import { Fragment, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { FAMILY_ROOM_LEDGER_KEY, emptyLedger, parseLedger, type FamilyRoomLedger } from "@/lib/family-room-ledger";
import { resolveFamilyRoom, type FamilyRoomSubject, type FamilyRoomView } from "@/lib/family-room-status";

/**
 * The family-room ledger (app_settings.family_room_ledger, filled by the hourly job from Claude's summary mail). Admin-only table:
 * the same query key is shared by every badge on a page, so it is read once. A failed read gives an empty ledger (the badge then
 * falls back to the booking's own columns).
 */
export function useFamilyRoomLedger(): FamilyRoomLedger | undefined {
  const q = useQuery({
    queryKey: ["family-room-ledger"],
    staleTime: 60_000,
    queryFn: async (): Promise<FamilyRoomLedger> => {
      try {
        const { data } = await (supabase as any).from("app_settings").select("value").eq("key", FAMILY_ROOM_LEDGER_KEY).maybeSingle();
        return parseLedger(data?.value ?? null);
      } catch {
        return emptyLedger();
      }
    },
  });
  return q.data;
}

const TONE_CLASS: Record<FamilyRoomView["tone"], string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  // Not booked = the one that needs action: soft red-pink, a little bolder than the others.
  bad: "border-rose-300 bg-rose-50 font-semibold text-rose-700",
  muted: "border-transparent bg-muted text-muted-foreground",
};

/** Hours inside Hebrew text are shown left-to-right, so "14:00–15:55" never flips. */
function withLtrTimes(text: string): ReactNode {
  const parts = text.split(/(\d{1,2}:\d{2}(?:–\d{1,2}:\d{2})?)/g);
  return parts.map((p, i) =>
    i % 2 === 1 ? (
      <bdi key={i} dir="ltr">
        {p}
      </bdi>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    ),
  );
}

/**
 * One small tag with the family-room state of a studio booking / order: נקבע / נקבע חלקית / לא נקבע / טרם נבדק.
 * `variant="line"` also writes the hours or the reason after the tag. Display only (admin); nothing is sent to a client.
 */
export function FamilyRoomBadge({
  subject,
  variant = "tag",
  block = false,
  className = "",
}: {
  subject: FamilyRoomSubject | null;
  variant?: "tag" | "line";
  /** true = on its own line (a flex box), false = flows inline with its neighbours */
  block?: boolean;
  className?: string;
}) {
  const ledger = useFamilyRoomLedger();
  if (!subject || !ledger) return null;
  const view = resolveFamilyRoom(subject, ledger);
  if (!view) return null;
  return (
    <span className={`${block ? "flex" : "inline-flex"} flex-wrap items-center gap-x-2 gap-y-0.5 ${className}`} data-family-room={view.state}>
      <span
        title={view.detail ?? undefined}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] leading-4 ${TONE_CLASS[view.tone]}`}
      >
        <span aria-hidden>🛋</span>
        {view.tag}
      </span>
      {variant === "line" && view.detail && (
        <span className={`text-xs ${view.tone === "bad" ? "text-rose-700" : "text-muted-foreground"}`}>{withLtrTimes(view.detail)}</span>
      )}
    </span>
  );
}
