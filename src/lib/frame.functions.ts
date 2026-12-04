// Server side of the "Frame" admin page (/admin/frame): stores the app's documents in `frame_docs`
// (admin-only table) and lists new clients from the site's own orders so Frame can import them.
// Every function checks the admin role; the table also has an admin-only RLS policy.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { findNewbornPackage } from "@/lib/newborn-packages";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

/** Tables of the Frame app that are mirrored here. Photos and fonts stay in the browser. */
const TABLES = ["clients", "albums", "contracts", "messages", "captions", "packages", "kv"] as const;
const IMPORT_TBL = "_import";
const PAGE = 500;


const BUNDLE_FILE = "frame-clients-import.json";

/** Walks a Gmail message payload for the part that carries the bundle file. */
function findAttachment(part: any): { attachmentId: string } | null {
  if (!part) return null;
  if (part.filename === BUNDLE_FILE && part.body?.attachmentId) return { attachmentId: part.body.attachmentId };
  for (const p of part.parts ?? []) {
    const f = findAttachment(p);
    if (f) return f;
  }
  return null;
}

/**
 * First-run import: the clients file (frame-clients-import.json) was mailed to the studio mailbox as an attachment,
 * so the client data never has to be committed anywhere. Returns the parsed bundle or null (nothing found / unreadable).
 */
async function bundleFromMail(): Promise<any | null> {
  try {
    const { listGmailAccounts, gmailApi } = await import("@/integrations/google/gmail.server");
    const accounts = await listGmailAccounts();
    const acc = accounts.find((a) => a.email === "m0548529277@gmail.com") ?? accounts[0];
    if (!acc) return null;
    const q = encodeURIComponent(`filename:${BUNDLE_FILE} newer_than:90d`);
    const list = await gmailApi<{ messages?: { id: string }[] }>(acc.connKey, `/users/me/messages?q=${q}&maxResults=5`);
    for (const m of list?.messages ?? []) {
      const msg = await gmailApi<any>(acc.connKey, `/users/me/messages/${encodeURIComponent(m.id)}?format=full`);
      const att = findAttachment(msg?.payload);
      if (!att) continue;
      const data = await gmailApi<{ data?: string }>(
        acc.connKey,
        `/users/me/messages/${encodeURIComponent(m.id)}/attachments/${encodeURIComponent(att.attachmentId)}`,
      );
      if (!data?.data) continue;
      const json = Buffer.from(data.data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      const parsed = JSON.parse(json);
      if (parsed?.kind === "frame-clients-import" && Array.isArray(parsed.clients) && Array.isArray(parsed.packages)) return parsed;
    }
  } catch (e) {
    console.error("[SWEETBABY] frame bundle from mail failed", e);
  }
  return null;
}

export type FrameDoc = { tbl: string; id: string; data: any };

export const loadFrameDocs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const db = context.supabase as any;
    const docs: FrameDoc[] = [];
    let bundle: any = null;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from("frame_docs")
        .select("tbl, id, data")
        .order("tbl")
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const r of data ?? []) {
        if (r.tbl === IMPORT_TBL) {
          if (r.id === "clients-v1") bundle = r.data;
        } else if ((TABLES as readonly string[]).includes(r.tbl)) docs.push({ tbl: r.tbl, id: r.id, data: r.data });
      }
      if (!data || data.length < PAGE) break;
    }
    // First open only: no bundle stored yet and nothing imported yet -> look for the clients file in the studio mailbox.
    const imported = docs.some((d) => d.tbl === "kv" && d.id === "importedV1");
    if (!bundle && !imported) {
      const found = await bundleFromMail();
      if (found) {
        const { error } = await db
          .from("frame_docs")
          .upsert({ tbl: IMPORT_TBL, id: "clients-v1", data: found, updated_at: new Date().toISOString() }, { onConflict: "tbl,id" });
        if (error) console.error("[SWEETBABY] frame bundle store failed", error.message);
        bundle = found;
      }
    }
    return { docs, bundle };
  });

const docSchema = z.object({ tbl: z.enum(TABLES), id: z.string().min(1).max(300), data: z.any() });
const delSchema = z.object({ tbl: z.enum(TABLES), id: z.string().min(1).max(300) });

export const saveFrameDocs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        upserts: z.array(docSchema).max(200).default([]),
        deletes: z.array(delSchema).max(500).default([]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const db = context.supabase as any;
    const now = new Date().toISOString();
    if (data.upserts.length) {
      const rows = data.upserts.map((d) => ({ tbl: d.tbl, id: d.id, data: d.data ?? {}, updated_at: now }));
      const { error } = await db.from("frame_docs").upsert(rows, { onConflict: "tbl,id" });
      if (error) throw new Error(error.message);
    }
    for (const d of data.deletes) {
      const { error } = await db.from("frame_docs").delete().eq("tbl", d.tbl).eq("id", d.id);
      if (error) throw new Error(error.message);
    }
    return { saved: data.upserts.length, deleted: data.deletes.length };
  });

export type FrameSiteClient = {
  ref: string; // newborn:<id> / outdoor:<id>
  kind: "newborn" | "outdoor";
  name: string;
  phone: string;
  email: string | null;
  packageName: string;
  price: number;
  paid: number;
  sessionDate: string | null;
  sessionTime: string | null;
  notes: string | null;
  contractSentAt: string | null;
  contractSignedAt: string | null;
  dateDepositAt: string | null;
  shootDoneAt: string | null;
  photosSentAt: string | null;
  editingDoneAt: string | null;
  albumDesignDoneAt: string | null;
  printingDoneAt: string | null;
  deliveredAt: string | null;
  paymentDoneAt: string | null;
  createdAt: string | null;
};

/** The studio site's own photography clients (newborn + outdoor orders), for the "import from the site" button. */
export const listFrameSiteClients = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const db = context.supabase as any;
    const out: FrameSiteClient[] = [];
    const [nb, od] = await Promise.all([
      db
        .from("newborn_package_orders")
        .select(
          "id, package_id, total_price, amount_paid, contact_name, contact_phone, contact_email, session_date, session_time, notes, contract_sent_at, contract_confirmed_at, date_deposit_at, shoot_done_at, photos_sent_at, editing_done_at, album_design_done_at, printing_done_at, delivered_at, payment_done_at, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(500),
      db
        .from("outdoor_package_orders")
        .select(
          "id, package_name, total_price, amount_paid, contact_name, contact_phone, contact_email, session_date, session_time, notes, contract_sent_at, contract_confirmed_at, date_deposit_at, shoot_done_at, photos_sent_at, editing_done_at, album_design_done_at, printing_done_at, delivered_at, payment_done_at, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(500),
    ]);
    if (nb.error) throw new Error(nb.error.message);
    if (od.error) throw new Error(od.error.message);
    const map = (r: any, kind: "newborn" | "outdoor", packageName: string): FrameSiteClient => ({
      ref: `${kind}:${r.id}`,
      kind,
      name: r.contact_name ?? "",
      phone: r.contact_phone ?? "",
      email: r.contact_email ?? null,
      packageName,
      price: Number(r.total_price ?? 0),
      paid: Number(r.amount_paid ?? 0),
      sessionDate: r.session_date ?? null,
      sessionTime: r.session_time ?? null,
      notes: r.notes ?? null,
      contractSentAt: r.contract_sent_at ?? null,
      contractSignedAt: r.contract_confirmed_at ?? null,
      dateDepositAt: r.date_deposit_at ?? null,
      shootDoneAt: r.shoot_done_at ?? null,
      photosSentAt: r.photos_sent_at ?? null,
      editingDoneAt: r.editing_done_at ?? null,
      albumDesignDoneAt: r.album_design_done_at ?? null,
      printingDoneAt: r.printing_done_at ?? null,
      deliveredAt: r.delivered_at ?? null,
      paymentDoneAt: r.payment_done_at ?? null,
      createdAt: r.created_at ?? null,
    });
    for (const r of nb.data ?? []) out.push(map(r, "newborn", findNewbornPackage(r.package_id)?.name ?? "ניו בורן"));
    for (const r of od.data ?? []) out.push(map(r, "outdoor", r.package_name || "צילומי חוץ"));
    return { clients: out };
  });
