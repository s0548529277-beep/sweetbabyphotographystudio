// Admin read: how many proof photos / picks / edited photos each gallery has, for the status chips on the client cards.
// One paged read per image table (ids + two small columns), never one query per client.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { EMPTY_GALLERY_COUNTS, type GalleryCounts } from "./gallery-progress";

export type GalleryCountsMap = {
  newborn: Record<string, GalleryCounts>;
  outdoor: Record<string, GalleryCounts>;
  general: Record<string, GalleryCounts>;
};

const PAGE = 1000;
const MAX_PAGES = 40;

async function countTable(db: any, table: string, idCol: string): Promise<Record<string, GalleryCounts>> {
  const out: Record<string, GalleryCounts> = {};
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await db
      .from(table)
      .select(`${idCol}, kind, selected`)
      .order("id", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error || !data?.length) break;
    for (const r of data as any[]) {
      const key = String(r[idCol]);
      const m = (out[key] ??= { ...EMPTY_GALLERY_COUNTS });
      if (r.kind === "proof") {
        m.proofs += 1;
        if (r.selected) m.selected += 1;
      } else if (r.kind === "edited") m.edited += 1;
    }
    if (data.length < PAGE) break;
  }
  return out;
}

export const getGalleryCounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GalleryCountsMap> => {
    const db = context.supabase as any;
    const { data: roles } = await db.from("user_roles").select("role").eq("user_id", context.userId);
    if (!roles?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
    const [newborn, outdoor, general] = await Promise.all([
      countTable(db, "newborn_order_images", "order_id"),
      countTable(db, "outdoor_order_images", "order_id"),
      countTable(db, "photo_client_images", "workflow_id"),
    ]);
    return { newborn, outdoor, general };
  });
