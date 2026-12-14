// Pure rules for the desktop alert "a customer sent a new WhatsApp message" (admin pages). No I/O, tested in whatsapp-desktop-alert.test.ts.
import type { IncomingAlertItem } from "./whatsapp-inbox";

/** A message older than this is never announced (a tab that was asleep must not play back an old backlog). */
export const DESKTOP_ALERT_MAX_AGE_MS = 10 * 60 * 1000;

export function incomingTime(item: Pick<IncomingAlertItem, "at">): number {
  const t = new Date(item.at).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** The newest customer message time in the list (ms), or null when there is none. */
export function newestIncomingAt(incoming: Pick<IncomingAlertItem, "at">[]): number | null {
  let max: number | null = null;
  for (const i of incoming) {
    const t = incomingTime(i);
    if (t > 0 && (max === null || t > max)) max = t;
  }
  return max;
}

/**
 * Which messages to announce now: newer than `seenAt` (ms of the newest one already announced) and not older than `maxAgeMs`.
 * `seenAt` null = this browser has never announced anything, so nothing is announced yet (the caller then just remembers the
 * newest message, so opening the admin never plays back old messages). Oldest first, at most `max`.
 */
export function messagesToAnnounce(
  incoming: IncomingAlertItem[],
  seenAt: number | null,
  now: number,
  maxAgeMs = DESKTOP_ALERT_MAX_AGE_MS,
  max = 3,
): IncomingAlertItem[] {
  if (seenAt === null) return [];
  return incoming
    .filter((i) => {
      const t = incomingTime(i);
      return t > seenAt && now - t <= maxAgeMs;
    })
    .sort((a, b) => incomingTime(a) - incomingTime(b))
    .slice(-max);
}

export type DesktopAlertText = { title: string; body: string; tag: string; phone: string };

/** The text of one alert for a list of new messages (from messagesToAnnounce, oldest first): one message = its sender, several = a count. */
export function alertTextFor(items: IncomingAlertItem[]): DesktopAlertText | null {
  if (!items.length) return null;
  const last = items[items.length - 1];
  const senders = new Set(items.map((i) => i.phone));
  if (items.length === 1) {
    return { title: `💬 ${last.name}`, body: last.preview || "הודעה חדשה בוואטסאפ", tag: `wa-${last.phone}`, phone: last.phone };
  }
  if (senders.size === 1) {
    return { title: `💬 ${last.name} — ${items.length} הודעות חדשות`, body: last.preview || "הודעה חדשה בוואטסאפ", tag: `wa-${last.phone}`, phone: last.phone };
  }
  return {
    title: `💬 ${items.length} הודעות חדשות בוואטסאפ`,
    body: `${last.name}: ${last.preview || "הודעה חדשה"}`,
    tag: "wa-multi",
    phone: last.phone,
  };
}
