// Server side of the ready-made WhatsApp buttons: reads / saves the list (app_settings key `whatsapp_quick_buttons`, one JSON string,
// no migration), finds the photos of a category, signs uploaded files and prepares one press for the browser to send.
// Site specific parts (storage bucket, photo sets, public galleries) are here and in whatsapp-quick-buttons-defaults.ts; the rules
// are in the pure module whatsapp-quick-buttons.ts. A client's private gallery is never read: only the photo sets chosen in
// /admin/email-photos, the public portfolio galleries of the site (page_images, hidden and configuration rows left out) and files
// shipped with the site.
import { publicChatPhotos } from "./chat-gallery";
import { emailThumbUrl, toSiteMediaUrl } from "./media-url";
import { loadPhotoSets } from "./price-list-photos.server";
import {
  QUICK_BUTTONS_KEY,
  QUICK_BUTTONS_VERSION,
  QUICK_LIMITS,
  checkQuickUpload,
  checkStepMedia,
  compactForSave,
  interleavePhotoLists,
  mediaInfo,
  mergePhotoLists,
  mergeWithDefaults,
  planQuickSend,
  resolveMediaUrl,
  sentSummary,
  uploadExt,
  validateSavedList,
  type MediaRef,
  type PreparedStep,
  type QuickButton,
  type QuickButtonsState,
} from "./whatsapp-quick-buttons";
import {
  INSPIRATION_SOURCE_TOPICS,
  INSPIRATION_TOPIC,
  QUICK_BUTTON_DEFAULTS,
  QUICK_SITE_ORIGIN,
  QUICK_TOPIC_IDS,
  QUICK_VALIDATE_OPTIONS,
  TOPIC_PAGE_SOURCES,
  TOPIC_STATIC_PHOTOS,
} from "./whatsapp-quick-buttons-defaults";

const BUCKET = "items";
/** A file that goes to WhatsApp is signed for a week, like every file sent from the inbox (the thread shows it from the stored address). */
const SIGN_SEND_SECONDS = 60 * 60 * 24 * 7;
const SIGN_PREVIEW_SECONDS = 60 * 60 * 6;

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const absolute = (u: string): string => (u.startsWith("/") && !u.startsWith("//") ? `${QUICK_SITE_ORIGIN}${u}` : u);

// ---- the saved list ------------------------------------------------------------------------------------------------------

async function readSavedRaw(): Promise<unknown[]> {
  try {
    const { data } = await (await db()).from("app_settings").select("value").eq("key", QUICK_BUTTONS_KEY).maybeSingle();
    if (!data?.value) return [];
    const parsed = JSON.parse(String(data.value));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.buttons)) return parsed.buttons;
    return [];
  } catch (e) {
    console.warn("[SWEETBABY] quick buttons read failed, using the defaults", (e as Error)?.message ?? e);
    return [];
  }
}

/** The list the screens show: what she saved on top of the site's default buttons. Never throws (a failed read = the defaults). */
export async function loadQuickButtons(): Promise<QuickButton[]> {
  return mergeWithDefaults(await readSavedRaw(), QUICK_BUTTON_DEFAULTS, QUICK_VALIDATE_OPTIONS);
}

export type SaveResult = { ok: true; buttons: QuickButton[] } | { ok: false; errors: string[] };

/** Validates and stores the list. The errors come back in Hebrew and nothing is stored when there is one. */
export async function saveQuickButtons(raw: unknown): Promise<SaveResult> {
  const check = validateSavedList(raw, QUICK_BUTTON_DEFAULTS, QUICK_VALIDATE_OPTIONS);
  if (!check.ok) return check;
  const value = JSON.stringify({ version: QUICK_BUTTONS_VERSION, buttons: compactForSave(check.buttons, QUICK_BUTTON_DEFAULTS) });
  const { error } = await (await db()).from("app_settings").upsert({ key: QUICK_BUTTONS_KEY, value, updated_at: new Date().toISOString() });
  if (error) throw new Error("השמירה נכשלה, נסי שוב");
  return { ok: true, buttons: check.buttons };
}

// ---- photos of a category -----------------------------------------------------------------------------------------------

/**
 * The photos of each category, up to `limit` each, as https addresses WhatsApp can fetch (signed storage addresses go through the
 * site's /media proxy). Order: the photos she chose for the category (/admin/email-photos), then the public gallery pages of the
 * site, then the files shipped with the site. Every source is best effort: a failed read leaves that source out.
 */
export async function loadTopicPhotoMap(topics: readonly string[], limit: number = QUICK_LIMITS.topicPhotos): Promise<Record<string, string[]>> {
  const asked = Array.from(new Set(topics.filter(Boolean)));
  const out: Record<string, string[]> = {};
  if (!asked.length) return out;
  const plain = asked.filter((t) => t !== INSPIRATION_TOPIC);
  const wantsInspiration = asked.includes(INSPIRATION_TOPIC);
  // "השראה" is built from the six categories: the first photo of each, then the second of each, and so on (never a private gallery).
  const categories = await loadCategoryPhotos(wantsInspiration ? Array.from(new Set([...plain, ...INSPIRATION_SOURCE_TOPICS])) : plain, limit);
  for (const t of plain) out[t] = categories[t] ?? [];
  if (wantsInspiration) out[INSPIRATION_TOPIC] = interleavePhotoLists(INSPIRATION_SOURCE_TOPICS.map((t) => categories[t] ?? []), limit);
  return out;
}

async function loadCategoryPhotos(wanted: readonly string[], limit: number): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  if (!wanted.length) return out;

  let strips: Record<string, string[]> = {};
  try {
    strips = (await loadPhotoSets()).strips as Record<string, string[]>;
  } catch (e) {
    console.warn("[SWEETBABY] quick buttons: photo sets read failed", (e as Error)?.message ?? e);
  }

  const pages = Array.from(new Set(wanted.flatMap((t) => TOPIC_PAGE_SOURCES[t] ?? [])));
  const rowsByPage = new Map<string, Array<{ url: string; caption: string | null; source: string; hidden: boolean }>>();
  if (pages.length) {
    try {
      const { data, error } = await (await db())
        .from("page_images")
        .select("url, caption, page, source, hidden")
        .in("page", pages)
        .order("sort_order")
        .order("created_at")
        .limit(3000);
      if (error) throw error;
      for (const r of (data ?? []) as any[]) {
        const list = rowsByPage.get(r.page) ?? [];
        list.push({ url: String(r.url ?? ""), caption: r.caption ?? null, source: String(r.source ?? ""), hidden: !!r.hidden });
        rowsByPage.set(r.page, list);
      }
    } catch (e) {
      console.warn("[SWEETBABY] quick buttons: gallery read failed", (e as Error)?.message ?? e);
    }
  }

  for (const topic of wanted) {
    const fromPages = (TOPIC_PAGE_SOURCES[topic] ?? []).map((page) =>
      publicChatPhotos(rowsByPage.get(page) ?? [], 3000).map((r) => emailThumbUrl(absolute(r.url), 1200)),
    );
    const shipped = (TOPIC_STATIC_PHOTOS[topic] ?? []).map(absolute);
    out[topic] = mergePhotoLists([strips[topic] ?? [], ...fromPages, shipped], limit);
  }
  return out;
}

// ---- storage ------------------------------------------------------------------------------------------------------------

async function signMany(paths: readonly string[], seconds: number): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths));
  const out: Record<string, string> = {};
  if (!unique.length) return out;
  try {
    const { data } = await (await db()).storage.from(BUCKET).createSignedUrls(unique, seconds);
    for (const row of (data ?? []) as Array<{ path: string | null; signedUrl: string | null }>) {
      if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
    }
  } catch (e) {
    console.warn("[SWEETBABY] quick buttons: signing failed", (e as Error)?.message ?? e);
  }
  return out;
}

async function signOne(path: string, seconds: number): Promise<string> {
  const { data, error } = await (await db()).storage.from(BUCKET).createSignedUrl(path, seconds);
  if (error || !data?.signedUrl) throw new Error("הקובץ לא נמצא באחסון. אפשר להעלות אותו מחדש בניהול הכפתורים");
  return data.signedUrl;
}

/** Everything the ready-made buttons screens need in one read. */
export async function loadQuickButtonsState(): Promise<QuickButtonsState> {
  const buttons = await loadQuickButtons();
  const storagePaths: string[] = [];
  for (const b of buttons) {
    if (b.media?.type === "storage") storagePaths.push(b.media.path);
    for (const p of b.photos ?? []) if (p.type === "storage") storagePaths.push(p.path);
  }
  const [signed, topics] = await Promise.all([signMany(storagePaths, SIGN_PREVIEW_SECONDS), loadTopicPhotoMap(QUICK_TOPIC_IDS)]);
  const storagePreviews: Record<string, string> = {};
  for (const [path, url] of Object.entries(signed)) storagePreviews[path] = toSiteMediaUrl(url);
  const topicFirst: Record<string, string | null> = {};
  const topicCounts: Record<string, number> = {};
  for (const id of QUICK_TOPIC_IDS) {
    topicFirst[id] = topics[id]?.[0] ?? null;
    topicCounts[id] = topics[id]?.length ?? 0;
  }
  return { buttons, storagePreviews, topicFirst, topicCounts };
}

export type UploadedMedia = { ref: Extract<MediaRef, { type: "storage" }>; previewUrl: string };

/** Stores a picture or video the admin picked under `whatsapp-quick/` and returns the reference to keep in the button. */
export async function storeQuickMedia(input: { bytes: Buffer; kind: "image" | "video"; mime: string; fileName?: string }): Promise<UploadedMedia> {
  const size = input.bytes.byteLength;
  const problem = checkQuickUpload({ kind: input.kind, mime: input.mime, size, fileName: input.fileName });
  if (problem) throw new Error(problem);
  const ext = uploadExt(input.kind, input.mime);
  const path = `whatsapp-quick/${crypto.randomUUID()}.${ext}`;
  const contentType = ext === "png" ? "image/png" : ext === "jpg" ? "image/jpeg" : ext === "3gp" ? "video/3gpp" : "video/mp4";
  const { error } = await (await db()).storage.from(BUCKET).upload(path, input.bytes, { contentType, upsert: false });
  if (error) throw new Error("שמירת הקובץ באחסון נכשלה, נסי שוב");
  const name = (input.fileName ?? "").trim().slice(0, 120);
  const ref: UploadedMedia["ref"] = { type: "storage", path, size, ...(name ? { name } : {}) };
  return { ref, previewUrl: toSiteMediaUrl(await signOne(path, SIGN_PREVIEW_SECONDS)) };
}

// ---- one press ----------------------------------------------------------------------------------------------------------

/**
 * A file on this site's own domain must really be there before the send starts (a page that is not built yet answers with the
 * site's home page, not an error). The /media proxy is not checked (it only serves GET). Network trouble in the check itself is
 * not an error: WhatsApp then decides.
 */
async function assertShippedFileExists(url: string, kind: "image" | "video", label: string): Promise<void> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return;
  }
  if (u.origin !== QUICK_SITE_ORIGIN || u.pathname.startsWith("/media/")) return;
  const missing = new Error(`הקובץ של ״${label}״ עדיין לא נמצא באתר, ולכן אי אפשר לשלוח אותו. אפשר להעלות קובץ אחר בניהול הכפתורים`);
  try {
    const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(6000) });
    if (res.status === 405 || res.status === 501) return;
    if (!res.ok) throw missing;
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    if (type && !type.startsWith(`${kind}/`)) throw missing;
    const size = Number(res.headers.get("content-length") ?? 0);
    const limit = kind === "video" ? QUICK_LIMITS.videoBytes : QUICK_LIMITS.imageBytes;
    if (size > limit) {
      throw new Error(`הקובץ של ״${label}״ גדול מדי לוואטסאפ (${(size / 1024 / 1024).toFixed(1)}MB). אפשר לשלוח ${kind === "video" ? "סרטון עד 16MB" : "תמונה עד 5MB"}`);
    }
  } catch (e) {
    if (e === missing || (e instanceof Error && e.message.startsWith("הקובץ"))) throw e;
    // a network failure of the check itself: let WhatsApp decide
  }
}

export type PreparedSend = { label: string; summary: string; steps: PreparedStep[] };

/**
 * Turns one press of a button into the steps the browser sends one after the other (with the existing WhatsApp send functions):
 * every address is resolved (a file shipped with the site becomes absolute, an uploaded file is signed for a week), a photos
 * button gets the photos of its category (up to ten), and a file that is missing or too big is refused here, in Hebrew, before
 * the first message goes out. Throws Error with a Hebrew message.
 */
export async function prepareQuickSend(buttonId: string): Promise<PreparedSend> {
  const buttons = await loadQuickButtons();
  const button = buttons.find((b) => b.id === buttonId);
  if (!button) throw new Error("הכפתור לא נמצא. רענני את המסך ונסי שוב");
  if (!button.enabled) throw new Error("הכפתור הזה מבוטל. אפשר להפעיל אותו בניהול הכפתורים");

  const topicUrls = button.kind === "photos" && !button.photos?.length && button.topic ? ((await loadTopicPhotoMap([button.topic]))[button.topic] ?? []) : [];
  const plan = planQuickSend(button, topicUrls);
  if ("error" in plan) throw new Error(plan.error);

  const steps: PreparedStep[] = [];
  for (const s of plan.steps) {
    if (s.type === "text") {
      steps.push({ type: "text", text: s.text });
      continue;
    }
    const media = s.media!;
    const tooBig = checkStepMedia(s.type, media);
    if (tooBig) throw new Error(tooBig);
    const url = await resolveMediaUrl(media, QUICK_SITE_ORIGIN, (p) => signOne(p, SIGN_SEND_SECONDS));
    const info = mediaInfo(media.type === "storage" ? media.path : url, media.type === "storage" ? media.name : undefined);
    steps.push({ type: s.type, url, ...(s.caption ? { caption: s.caption } : {}), filename: info.filename, mime: info.mime });
  }

  // the files shipped with the site, checked together (a ten-photo category is ten quick requests, not ten in a row)
  const shipped = Array.from(new Set(steps.filter((s) => s.url).map((s) => `${s.type}|${s.url}`)));
  await Promise.all(shipped.map((k) => assertShippedFileExists(k.slice(k.indexOf("|") + 1), k.startsWith("video") ? "video" : "image", button.label)));

  return { label: button.label, summary: sentSummary(steps), steps };
}
