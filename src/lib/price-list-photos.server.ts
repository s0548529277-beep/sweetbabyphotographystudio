// Server side of the photo sets (see price-list-photos.ts): reads the saved setting + the draft assistant's sample photos once and
// returns the resolved strips. Shared by the draft assistant, the one-click mails, the sample route and /admin/email-photos.
import { PHOTOS_BASE_KEY_LEGACY, PHOTO_SETS_KEY, resolvePhotoSets, sanitizePhotoSets, type PhotoSetsSetting, type ResolvedPhotoSets } from "./price-list-photos";

async function readSetting(key: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", key).maybeSingle();
  return data?.value ? String(data.value) : null;
}

export async function readSavedPhotoSets(): Promise<PhotoSetsSetting> {
  try {
    const raw = await readSetting(PHOTO_SETS_KEY);
    return sanitizePhotoSets(raw ? JSON.parse(raw) : {});
  } catch {
    return { strips: {}, cards: {} };
  }
}

export async function readLegacySamplePhotos(): Promise<{ newborn: string[]; family: string[] }> {
  try {
    const raw = await readSetting(PHOTOS_BASE_KEY_LEGACY);
    const j = raw ? (JSON.parse(raw) as { newborn?: unknown; family?: unknown }) : {};
    const pick = (v: unknown) => (Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && u.startsWith("http")) : []);
    return { newborn: pick(j.newborn), family: pick(j.family) };
  } catch {
    return { newborn: [], family: [] };
  }
}

/** The strips of every topic, each address made safe for a mail (signed storage addresses go through the site's /media proxy). */
export async function loadPhotoSets(): Promise<ResolvedPhotoSets> {
  const [saved, legacy, { emailThumbUrl }] = await Promise.all([readSavedPhotoSets(), readLegacySamplePhotos(), import("./media-url")]);
  const site = "https://sweetbabyphoto.shop";
  return resolvePhotoSets(saved, legacy, (u) => (u.startsWith("/") && !u.startsWith("//") ? `${site}${u}` : emailThumbUrl(u, 600)));
}
