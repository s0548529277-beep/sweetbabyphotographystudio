// Frame (פריים) inside the admin: the photographers' workflow app (contract -> shoot plan -> upload -> cull ->
// client selection -> edit -> album design -> approval, plus messages, caption/name designs and insights).
// The app is a separate static build (public/frame, shell served by /frame-app) shown in an iframe, so its styles
// and code can never touch the rest of the site. This page is the BRIDGE: it is the only one that talks to the
// database (admin-only table `frame_docs`), the app asks for data / saves over postMessage (same origin only).
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Aperture, CloudCheck, CloudOff, Loader2, RefreshCw } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminUI";
import { requireAdminOption } from "@/lib/require-admin-option";
import { listFrameSiteClients, loadFrameDocs, saveFrameDocs } from "@/lib/frame.functions";

export const Route = createFileRoute("/_authenticated/admin/frame")({
  beforeLoad: () => requireAdminOption("admin_frame"),
  component: FramePage,
});

type Doc = { tbl: string; id: string; data?: unknown };
type Status = "idle" | "saving" | "saved" | "error";

function FramePage() {
  const frame = useRef<HTMLIFrameElement>(null);
  const load = useServerFn(loadFrameDocs);
  const save = useServerFn(saveFrameDocs);
  const siteClients = useServerFn(listFrameSiteClients);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [key, setKey] = useState(0);
  // Saves go out one after another so an older version of a document can never overwrite a newer one.
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    const post = (msg: Record<string, unknown>) =>
      frame.current?.contentWindow?.postMessage({ src: "host", ...msg }, window.location.origin);

    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { src?: string; t?: string; docs?: Doc[] } | null;
      if (!m || m.src !== "frame") return;

      if (m.t === "ready") {
        load()
          .then((r) => post({ t: "init", docs: r.docs, bundle: r.bundle }))
          .catch((err) => {
            setStatus("error");
            setError(err instanceof Error ? err.message : String(err));
            post({ t: "init-failed", message: err instanceof Error ? err.message : String(err) });
          });
      } else if (m.t === "put") {
        const docs = (m.docs ?? []) as Doc[];
        const upserts = docs.filter((d) => d.data !== undefined) as { tbl: any; id: string; data: unknown }[];
        const deletes = docs.filter((d) => d.data === undefined) as { tbl: any; id: string }[];
        setStatus("saving");
        chain.current = chain.current
          .catch(() => undefined)
          .then(async () => {
            try {
              for (let i = 0; i < upserts.length; i += 100) {
                await save({ data: { upserts: upserts.slice(i, i + 100), deletes: [] } });
              }
              if (deletes.length) await save({ data: { upserts: [], deletes } });
              setStatus("saved");
              setError("");
              post({ t: "saved", n: docs.length });
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              setStatus("error");
              setError(msg);
              post({ t: "save-failed", message: msg, docs });
            }
          });
      } else if (m.t === "site-clients") {
        siteClients()
          .then((r) => post({ t: "site-clients", clients: r.clients }))
          .catch((err) => post({ t: "site-clients", clients: [], message: err instanceof Error ? err.message : String(err) }));
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [load, save, siteClients]);

  return (
    <div className="space-y-4">
      <AdminPageHeader
        icon={Aperture}
        eyebrow="תמונות וגלריות"
        title="פריים — ניהול לקוחות, בחירת תמונות ואלבומים"
        description="מסלול מלא ללקוחה: חוזה, תכנון, העלאה, סינון, בחירה, עריכה, אלבום ואישור. הנתונים נשמרים באתר, למנהלת בלבד."
        actions={
          <>
            <StatusPill status={status} error={error} />
            <button
              type="button"
              onClick={() => {
                setStatus("idle");
                setKey((k) => k + 1);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-sm hover:bg-muted"
            >
              <RefreshCw className="h-4 w-4" /> טעינה מחדש
            </button>
          </>
        }
      />
      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <iframe
          key={key}
          ref={frame}
          title="פריים"
          src="/frame-app?host=sb"
          className="block h-[calc(100vh-14rem)] min-h-[560px] w-full border-0"
          allow="clipboard-write; fullscreen"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        התמונות עצמן נשארות בדפדפן של המחשב שהעלה אותן (הן כבדות מדי לסנכרון בגרסה הזו). כל השאר, כולל לקוחות, חוזים,
        אלבומים והגדרות, נשמר באתר ונראה מכל מחשב.
      </p>
    </div>
  );
}

function StatusPill({ status, error }: { status: Status; error: string }) {
  if (status === "saving")
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> שומרת…
      </span>
    );
  if (status === "saved")
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-forest">
        <CloudCheck className="h-4 w-4" /> נשמר באתר
      </span>
    );
  if (status === "error")
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-destructive" title={error}>
        <CloudOff className="h-4 w-4" /> השמירה נכשלה
      </span>
    );
  return null;
}
