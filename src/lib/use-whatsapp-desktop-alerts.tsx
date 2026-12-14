import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useWhatsAppInbox } from "@/lib/use-whatsapp-inbox";
import { alertTextFor, messagesToAnnounce, newestIncomingAt } from "@/lib/whatsapp-desktop-alert";

const SEEN_KEY = "wa_desktop_alert_seen_at";

function readSeen(): number | null {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeSeen(ms: number) {
  try {
    window.localStorage.setItem(SEEN_KEY, String(ms));
  } catch {
    /* storage blocked: the alert may repeat after a refresh, nothing else breaks */
  }
}

/**
 * Screen alert for EVERY new message a customer sends on WhatsApp, on any admin page (the admin layout mounts it).
 * A real desktop notification when the browser allows it (it shows even when the tab is in the background), else a toast.
 * The browser's permission question is asked on the first click inside the admin, because browsers only allow it after a click.
 * Reads the same 20-second inbox summary the menu badge uses, so it costs no extra request. Nothing is announced the first
 * time (the newest message is only remembered), and nothing older than 10 minutes.
 */
export function useWhatsAppDesktopAlerts(enabled = true) {
  const q = useWhatsAppInbox();
  const navigate = useNavigate();
  const incoming = q.data?.incoming;

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "default") return;
    const ask = () => {
      try {
        void Notification.requestPermission();
      } catch {
        /* some browsers throw when asked outside a secure page: the toast fallback still works */
      }
    };
    window.addEventListener("click", ask, { once: true });
    return () => window.removeEventListener("click", ask);
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !incoming || typeof window === "undefined") return;
    const seen = readSeen();
    const newest = newestIncomingAt(incoming);
    const fresh = messagesToAnnounce(incoming, seen, Date.now());
    // remember first, so a second admin tab (same browser) does not announce the same message again
    if (newest !== null && (seen === null || newest > seen)) writeSeen(newest);
    const text = alertTextFor(fresh);
    if (!text) return;
    const open = () => {
      try {
        window.focus();
      } catch {
        /* ignore */
      }
      void navigate({ to: "/admin/whatsapp", search: { phone: text.phone } });
    };
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        const n = new Notification(text.title, { body: text.body, tag: text.tag, lang: "he", dir: "rtl" });
        n.onclick = () => {
          open();
          n.close();
        };
        return;
      } catch {
        /* some mobile browsers only allow notifications from a service worker: fall through to the toast */
      }
    }
    toast(text.title, { description: text.body, duration: 12000, action: { label: "פתיחה", onClick: open } });
  }, [incoming, enabled, navigate]);
}

/** Mounted once in the admin layout: renders nothing. */
export function WhatsAppDesktopAlerts({ enabled = true }: { enabled?: boolean }) {
  useWhatsAppDesktopAlerts(enabled);
  return null;
}
