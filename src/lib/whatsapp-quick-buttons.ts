// "כפתורים מוכנים" של וואטסאפ: כפתורים שמיכל בוחרת, מחליפה, מוסיפה ומבטלת, ולחיצה אחת שולחת ללקוחה
// מחירון כתמונה, תמונות של קטגוריה, סרטון, קישור או טקסט.
//
// PURE MODULE: no I/O and NO import of any kind, and nothing specific to one site, so the file is copied byte for byte
// to the photographer site (the site specific parts live in whatsapp-quick-buttons-defaults.ts). Everything a person
// sees comes back in Hebrew. A media address is https only (a file shipped with the site is a path that starts with "/",
// made absolute at send time; an uploaded file is a path in the storage bucket, signed again at every send).

export const QUICK_BUTTONS_KEY = "whatsapp_quick_buttons";
export const QUICK_BUTTONS_VERSION = 1;

export type QuickKind = "image" | "photos" | "video" | "link" | "text";
export type QuickGroup = "prices" | "photos" | "videos" | "links" | "texts";

export const QUICK_KINDS: Array<{ id: QuickKind; label: string; hint: string }> = [
  { id: "image", label: "תמונה אחת", hint: "מחירון מעוצב או כל תמונה אחת" },
  { id: "photos", label: "תמונות", hint: "עד 10 תמונות של קטגוריה, או התמונות שתבחרי" },
  { id: "video", label: "סרטון", hint: "סרטון עד 16MB, נשלח בהודעה אחת" },
  { id: "link", label: "קישור", hint: "כתובת אתר עם משפט קצר" },
  { id: "text", label: "טקסט", hint: "הודעת טקסט מוכנה" },
];

export const QUICK_GROUPS: Array<{ id: QuickGroup; label: string }> = [
  { id: "prices", label: "מחירונים" },
  { id: "photos", label: "תמונות" },
  { id: "videos", label: "סרטונים" },
  { id: "links", label: "קישורים" },
  { id: "texts", label: "טקסט" },
];

/** The group a new button of each kind lands in (she can move it to another group in the editor). */
export const GROUP_FOR_KIND: Record<QuickKind, QuickGroup> = {
  image: "prices",
  photos: "photos",
  video: "videos",
  link: "links",
  text: "texts",
};

export const QUICK_LIMITS = {
  label: 40,
  text: 3000,
  caption: 900,
  buttons: 80,
  customPhotos: 10,
  topicPhotos: 10,
  imageBytes: 5 * 1024 * 1024,
  videoBytes: 16 * 1024 * 1024,
  urlLength: 1000,
  /** Pause between two messages of one send (10 photos in a row), so they arrive in order. */
  photoGapMs: 600,
} as const;

/** A picture, video or file of a button: a file shipped with the site, an uploaded file (storage path) or an https address. */
export type MediaRef =
  | { type: "site"; path: string }
  | { type: "storage"; path: string; name?: string; size?: number }
  | { type: "url"; url: string };

export type QuickButton = {
  id: string;
  label: string;
  kind: QuickKind;
  group: QuickGroup;
  enabled: boolean;
  order: number;
  /** Set when the button comes with the site (it can be hidden and reset, never deleted). Never trusted from saved data. */
  builtin?: boolean;
  /** image / video: the one file. */
  media?: MediaRef;
  /** image / video / photos (first photo): optional caption. */
  caption?: string;
  /** photos: a category key (newborn, lifestyle, ...). Used when there is no custom list. */
  topic?: string;
  /** photos: her own pictures, up to 10. When there are any they are sent instead of the category's photos. */
  photos?: MediaRef[];
  /** link: the https address. */
  url?: string;
  /** link: the sentence before the address. text: the whole message. */
  text?: string;
};

export type ValidateResult = { ok: true; button: QuickButton } | { ok: false; errors: string[] };

export type ValidateOptions = {
  /** When given, a photos button must use one of these category keys. */
  topics?: readonly string[];
};

// ---- small checks -------------------------------------------------------------------------------------------------

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const TOPIC_RE = /^[a-z][a-z0-9_-]{0,30}$/;
const IMAGE_EXT = /\.(jpe?g|png)$/i;
const VIDEO_EXT = /\.(mp4|3gp)$/i;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** https only, no spaces, a real host name, no user name / password in the address. */
export function isHttpsUrl(u: unknown): u is string {
  if (typeof u !== "string" || u.length > QUICK_LIMITS.urlLength || /\s/.test(u)) return false;
  if (!/^https:\/\//i.test(u)) return false;
  try {
    const p = new URL(u);
    return p.protocol === "https:" && p.hostname.includes(".") && !p.username && !p.password;
  } catch {
    return false;
  }
}

/** The path part of an https address ("" when it cannot be read), for checking the file type. */
function pathOf(u: string): string {
  try {
    return new URL(u).pathname;
  } catch {
    return "";
  }
}

/** An https address of a jpg / png picture (the file type is read from the path, a query string is ignored). */
export function isImageHttpsUrl(u: unknown): u is string {
  return isHttpsUrl(u) && IMAGE_EXT.test(pathOf(u));
}

/** A file shipped with the site: "/whatsapp-price-lists/newborn.png". */
export function isSitePath(p: unknown): p is string {
  return typeof p === "string" && /^\/[A-Za-z0-9_\-./%]{1,300}$/.test(p) && !p.includes("..") && !p.includes("//");
}

/** A file uploaded from the manager: "whatsapp-quick/<uuid>.mp4". */
export function isStoragePath(p: unknown): p is string {
  return typeof p === "string" && /^whatsapp-quick\/[A-Za-z0-9._-]{1,120}$/.test(p) && !p.includes("..");
}

type MediaRule = { kind: "image" | "video"; allow: ReadonlyArray<MediaRef["type"]> };

/** Cleans one media reference; null when it is not allowed (wrong shape, not https, wrong file type). */
export function cleanMedia(raw: unknown, rule: MediaRule): MediaRef | null {
  if (!isObj(raw)) return null;
  const ext = rule.kind === "image" ? IMAGE_EXT : VIDEO_EXT;
  const type = raw.type;
  if (!rule.allow.includes(type as MediaRef["type"])) return null;
  if (type === "site") return isSitePath(raw.path) && ext.test(raw.path) ? { type: "site", path: raw.path } : null;
  if (type === "storage") {
    if (!isStoragePath(raw.path) || !ext.test(raw.path)) return null;
    const out: MediaRef = { type: "storage", path: raw.path };
    const name = str(raw.name).slice(0, 120);
    if (name) out.name = name;
    if (typeof raw.size === "number" && Number.isFinite(raw.size) && raw.size > 0) out.size = Math.round(raw.size);
    return out;
  }
  if (type === "url") return isHttpsUrl(raw.url) && ext.test(pathOf(raw.url)) ? { type: "url", url: raw.url } : null;
  return null;
}

const IMAGE_RULE: MediaRule = { kind: "image", allow: ["site", "storage", "url"] };
const VIDEO_RULE: MediaRule = { kind: "video", allow: ["site", "storage", "url"] };

const KIND_IDS = QUICK_KINDS.map((k) => k.id) as QuickKind[];
const GROUP_IDS = QUICK_GROUPS.map((g) => g.id) as QuickGroup[];

// ---- validation ---------------------------------------------------------------------------------------------------

/**
 * Validates one button (a draft from the editor or one read from storage) and returns the cleaned copy: trimmed texts and
 * only the fields that belong to its kind. The errors are Hebrew sentences for the editor.
 */
export function validateButton(raw: unknown, opts: ValidateOptions = {}): ValidateResult {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ["הכפתור לא תקין"] };

  const id = str(raw.id);
  if (!ID_RE.test(id)) errors.push("מזהה הכפתור לא תקין");

  const label = str(raw.label).replace(/\s+/g, " ");
  if (!label) errors.push("חסר שם לכפתור");
  else if (label.length > QUICK_LIMITS.label) errors.push(`השם ארוך מדי (עד ${QUICK_LIMITS.label} תווים)`);

  const kind = raw.kind as QuickKind;
  if (!KIND_IDS.includes(kind)) {
    errors.push("סוג הכפתור לא ידוע");
    return { ok: false, errors };
  }
  const group = GROUP_IDS.includes(raw.group as QuickGroup) ? (raw.group as QuickGroup) : GROUP_FOR_KIND[kind];
  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : true;
  const order = typeof raw.order === "number" && Number.isFinite(raw.order) ? raw.order : 0;

  const out: QuickButton = { id, label, kind, group, enabled, order };

  const caption = str(raw.caption);
  if (caption.length > QUICK_LIMITS.caption) errors.push(`הכיתוב ארוך מדי (עד ${QUICK_LIMITS.caption} תווים)`);

  if (kind === "image" || kind === "video") {
    const media = cleanMedia(raw.media, kind === "image" ? IMAGE_RULE : VIDEO_RULE);
    if (!media) errors.push(kind === "image" ? "לא נבחרה תמונה (קובץ jpg או png, או קישור https שנגמר ב-jpg / png)" : "לא נבחר סרטון (קובץ mp4, או קישור https שנגמר ב-mp4)");
    else out.media = media;
    if (caption) out.caption = caption;
  } else if (kind === "photos") {
    const topic = str(raw.topic);
    if (topic) {
      if (!TOPIC_RE.test(topic) || (opts.topics && !opts.topics.includes(topic))) errors.push("הקטגוריה לא מוכרת");
      else out.topic = topic;
    }
    const list: MediaRef[] = [];
    if (Array.isArray(raw.photos)) {
      if (raw.photos.length > QUICK_LIMITS.customPhotos) errors.push(`אפשר עד ${QUICK_LIMITS.customPhotos} תמונות`);
      const seen = new Set<string>();
      for (const p of raw.photos.slice(0, QUICK_LIMITS.customPhotos)) {
        const m = cleanMedia(p, IMAGE_RULE);
        if (!m) {
          errors.push("אחת התמונות לא תקינה (jpg או png, או קישור https שנגמר ב-jpg / png)");
          continue;
        }
        const key = m.type === "url" ? m.url : m.path;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push(m);
      }
    }
    if (list.length) out.photos = list;
    if (!out.topic && !list.length && !errors.some((e) => e.startsWith("הקטגוריה"))) errors.push("יש לבחור קטגוריה או כמה תמונות");
    if (caption) out.caption = caption;
  } else if (kind === "link") {
    const url = str(raw.url);
    if (!url) errors.push("חסר קישור");
    else if (!isHttpsUrl(url)) errors.push("הקישור חייב להתחיל ב-https:// ולהיות כתובת תקינה");
    else out.url = url;
    const text = str(raw.text);
    if (text.length > 600) errors.push("המשפט שלפני הקישור ארוך מדי (עד 600 תווים)");
    if (text) out.text = text;
  } else {
    const text = typeof raw.text === "string" ? raw.text.replace(/\r\n/g, "\n").trim() : "";
    if (!text) errors.push("חסר טקסט להודעה");
    else if (text.length > QUICK_LIMITS.text) errors.push(`הטקסט ארוך מדי (עד ${QUICK_LIMITS.text} תווים)`);
    else out.text = text;
  }

  return errors.length ? { ok: false, errors } : { ok: true, button: out };
}

// ---- order --------------------------------------------------------------------------------------------------------

const groupIndex = (g: QuickGroup) => GROUP_IDS.indexOf(g);

/** Stable sort by group (in the order of QUICK_GROUPS) and then by the button's own order. */
export function sortButtons<T extends { group: QuickGroup; order: number }>(list: readonly T[]): T[] {
  return list
    .map((b, i) => ({ b, i }))
    .sort((a, c) => groupIndex(a.b.group) - groupIndex(c.b.group) || a.b.order - c.b.order || a.i - c.i)
    .map((x) => x.b);
}

/** Sorts and numbers each group 10, 20, 30 ... (gaps leave room for a new built-in button between two others). */
export function renumber(list: readonly QuickButton[]): QuickButton[] {
  const counters = new Map<QuickGroup, number>();
  return sortButtons(list).map((b) => {
    const n = (counters.get(b.group) ?? 0) + 10;
    counters.set(b.group, n);
    return { ...b, order: n };
  });
}

/** Moves a button one place up or down inside its group (a hidden button counts too). Returns the same list when it cannot move. */
export function moveButton(list: readonly QuickButton[], id: string, dir: "up" | "down"): QuickButton[] {
  const all = renumber(list);
  const me = all.find((b) => b.id === id);
  if (!me) return all;
  const inGroup = all.filter((b) => b.group === me.group);
  const at = inGroup.findIndex((b) => b.id === id);
  const other = inGroup[dir === "up" ? at - 1 : at + 1];
  if (!other) return all;
  return renumber(all.map((b) => (b.id === me.id ? { ...b, order: other.order } : b.id === other.id ? { ...b, order: me.order } : b)));
}

/**
 * Sanitises a list of full buttons (anything that is not a valid button, a repeated id, or more than the limit is dropped)
 * and returns it sorted and numbered. Never throws.
 */
export function normalizeButtons(raw: unknown, opts: ValidateOptions = {}): QuickButton[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: QuickButton[] = [];
  for (const item of raw) {
    const r = validateButton(item, opts);
    if (!r.ok || seen.has(r.button.id)) continue;
    seen.add(r.button.id);
    out.push(r.button);
    if (out.length >= QUICK_LIMITS.buttons) break;
  }
  return renumber(out);
}

// ---- merge with the site's defaults -------------------------------------------------------------------------------

/** The part of a button that says what it sends (everything but its name, switch and place). */
function contentOf(b: QuickButton): string {
  return JSON.stringify({ k: b.kind, g: b.group, m: b.media ?? null, c: b.caption ?? "", t: b.topic ?? "", p: b.photos ?? [], u: b.url ?? "", x: b.text ?? "" });
}

/**
 * The saved list + the site's default buttons = what the screens show.
 *  - a saved button wins over the default of the same id (her name, her content, her switch, her place);
 *  - a saved entry of a built-in button that holds only {id, enabled, order, label?, group?} (see compactForSave) takes the
 *    CURRENT default content, so a later change to the default shows up for her too;
 *  - a built-in button that is not in the saved list is added (a new default appears by itself); a built-in button she
 *    switched off stays in the list with enabled:false so it can be brought back;
 *  - a saved built-in button whose content is no longer valid falls back to the default; an invalid custom one is dropped.
 */
export function mergeWithDefaults(saved: unknown, defaults: readonly QuickButton[], opts: ValidateOptions = {}): QuickButton[] {
  const byId = new Map(defaults.map((d) => [d.id, d] as const));
  const list = Array.isArray(saved) ? saved : [];
  const out: Array<QuickButton & { _rank: number }> = [];
  const seen = new Set<string>();

  for (const item of list) {
    if (!isObj(item)) continue;
    const id = str(item.id);
    if (!id || seen.has(id)) continue;
    const def = byId.get(id);
    let button: QuickButton | null = null;
    if (def && item.kind === undefined) {
      // a stub of a built-in button: only what she changed about it
      const label = str(item.label).replace(/\s+/g, " ");
      button = {
        ...def,
        label: label && label.length <= QUICK_LIMITS.label ? label : def.label,
        group: GROUP_IDS.includes(item.group as QuickGroup) ? (item.group as QuickGroup) : def.group,
        enabled: typeof item.enabled === "boolean" ? item.enabled : def.enabled,
        order: typeof item.order === "number" && Number.isFinite(item.order) ? item.order : def.order,
      };
    } else {
      const r = validateButton(item, opts);
      if (r.ok) button = r.button;
      else if (def) {
        button = { ...def, enabled: typeof item.enabled === "boolean" ? item.enabled : def.enabled };
      }
    }
    if (!button) continue;
    seen.add(id);
    out.push({ ...button, builtin: !!def, _rank: 0 });
  }
  for (const def of defaults) {
    if (seen.has(def.id)) continue;
    seen.add(def.id);
    out.push({ ...def, builtin: true, _rank: 1 });
  }

  const ordered = out
    .map((b, i) => ({ b, i }))
    .sort((a, c) => groupIndex(a.b.group) - groupIndex(c.b.group) || a.b.order - c.b.order || a.b._rank - c.b._rank || a.i - c.i)
    .map((x) => {
      const { _rank, ...rest } = x.b;
      void _rank;
      return rest as QuickButton;
    })
    .slice(0, QUICK_LIMITS.buttons);
  return renumber(ordered);
}

/**
 * What to store: a built-in button whose content is still the default is saved as a small stub (so the default can improve
 * later); everything else is saved in full. `builtin` is never stored.
 */
export function compactForSave(list: readonly QuickButton[], defaults: readonly QuickButton[]): Array<Record<string, unknown>> {
  const byId = new Map(defaults.map((d) => [d.id, d] as const));
  return renumber(list).map((b) => {
    const def = byId.get(b.id);
    if (def && contentOf(def) === contentOf(b)) {
      const stub: Record<string, unknown> = { id: b.id, enabled: b.enabled, order: b.order };
      if (b.label !== def.label) stub.label = b.label;
      return stub;
    }
    const { builtin, ...full } = b;
    void builtin;
    return full;
  });
}

/** The default of one built-in button, in the place it has now (for "החזרת ברירת מחדל" of a single button). */
export function resetToDefault(list: readonly QuickButton[], id: string, defaults: readonly QuickButton[]): QuickButton[] {
  const def = defaults.find((d) => d.id === id);
  if (!def) return [...list];
  return renumber(list.map((b) => (b.id === id ? { ...def, builtin: true, order: b.order } : b)));
}

// ---- new / edited buttons -----------------------------------------------------------------------------------------

/** A free id for a button she adds ("custom-4f9k2a"). `rand` is a parameter so tests are deterministic. */
export function makeCustomId(existing: Iterable<string>, rand: () => string = () => Math.random().toString(36).slice(2, 8)): string {
  const taken = new Set(existing);
  for (let i = 0; i < 50; i++) {
    const id = `custom-${rand().replace(/[^a-z0-9]/g, "").slice(0, 10) || "x"}`;
    if (!taken.has(id)) return id;
  }
  return `custom-${Date.now().toString(36)}`;
}

/** An empty button of a kind for the editor (it is not valid until she fills it in). */
export function emptyButton(kind: QuickKind, existing: Iterable<string>, rand?: () => string): QuickButton {
  const base: QuickButton = { id: makeCustomId(existing, rand), label: "", kind, group: GROUP_FOR_KIND[kind], enabled: true, order: 1_000_000, builtin: false };
  return kind === "photos" ? { ...base, photos: [] } : base;
}

// ---- editing the list ---------------------------------------------------------------------------------------------

/** Adds a new button at the end of its group. A repeated id gets a fresh one. */
export function addButton(list: readonly QuickButton[], button: QuickButton): QuickButton[] {
  const taken = new Set(list.map((b) => b.id));
  const id = taken.has(button.id) ? makeCustomId(taken) : button.id;
  return renumber([...list, { ...button, id, builtin: false, order: 1_000_000 }]);
}

/** Replaces the button with the same id; moving it to another group puts it at the end of that group. */
export function replaceButton(list: readonly QuickButton[], button: QuickButton): QuickButton[] {
  const old = list.find((b) => b.id === button.id);
  if (!old) return [...list];
  const moved = old.group !== button.group;
  return renumber(list.map((b) => (b.id === button.id ? { ...button, builtin: old.builtin, order: moved ? 1_000_000 : old.order } : b)));
}

/** Deletes a button she added herself. A built-in button is never deleted (switch it off instead): the list comes back unchanged. */
export function removeButton(list: readonly QuickButton[], id: string): QuickButton[] {
  const b = list.find((x) => x.id === id);
  if (!b || b.builtin) return [...list];
  return renumber(list.filter((x) => x.id !== id));
}

/** Whether a built-in button differs from its default (name, switch, place or content): "החזרת ברירת מחדל" is offered only then. */
export function differsFromDefault(b: QuickButton, defaults: readonly QuickButton[]): boolean {
  const def = defaults.find((d) => d.id === b.id);
  if (!def) return false;
  return contentOf(def) !== contentOf(b) || def.label !== b.label || def.enabled !== b.enabled;
}

export type SaveCheck = { ok: true; buttons: QuickButton[] } | { ok: false; errors: string[] };

/**
 * The check before a save: every button that carries its own content (all but the small stubs of unchanged built-in buttons)
 * must be valid, ids must not repeat and there is a limit on the count. The errors name the button, in Hebrew. On success
 * the merged list (what the screens show) comes back.
 */
export function validateSavedList(raw: unknown, defaults: readonly QuickButton[], opts: ValidateOptions = {}): SaveCheck {
  if (!Array.isArray(raw)) return { ok: false, errors: ["רשימת הכפתורים לא תקינה"] };
  if (raw.length > QUICK_LIMITS.buttons) return { ok: false, errors: [`אפשר עד ${QUICK_LIMITS.buttons} כפתורים`] };
  const byId = new Set(defaults.map((d) => d.id));
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isObj(item)) {
      errors.push("אחד הכפתורים לא תקין");
      continue;
    }
    const id = str(item.id);
    if (seen.has(id)) {
      errors.push("יש שני כפתורים עם אותו מזהה");
      continue;
    }
    seen.add(id);
    if (byId.has(id) && item.kind === undefined) continue; // a stub of a built-in button
    const r = validateButton(item, opts);
    if (!r.ok) {
      const name = str(item.label) || "כפתור בלי שם";
      for (const e of r.errors) errors.push(`${name}: ${e}`);
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, buttons: mergeWithDefaults(raw, defaults, opts) };
}

// ---- display helpers ----------------------------------------------------------------------------------------------

/** Buttons of one group in order; with `onlyEnabled` the hidden ones are left out. */
export function buttonsOfGroup(list: readonly QuickButton[], group: QuickGroup, onlyEnabled = false): QuickButton[] {
  return sortButtons(list.filter((b) => b.group === group && (!onlyEnabled || b.enabled)));
}

/** The groups that have at least one button (enabled ones only when `onlyEnabled`), in the order of QUICK_GROUPS. */
export function groupsWithButtons(list: readonly QuickButton[], onlyEnabled = false): Array<{ id: QuickGroup; label: string; count: number }> {
  return QUICK_GROUPS.map((g) => ({ id: g.id, label: g.label, count: buttonsOfGroup(list, g.id, onlyEnabled).length })).filter((g) => g.count > 0);
}

export function kindLabel(kind: QuickKind): string {
  return QUICK_KINDS.find((k) => k.id === kind)?.label ?? "";
}

/** One short Hebrew line about what a button sends ("עד 10 תמונות: ניו בורן"). */
export function describeSend(b: QuickButton, topicLabel: (topic: string) => string = (t) => t): string {
  if (b.kind === "image") return "תמונה אחת";
  if (b.kind === "video") return "סרטון";
  if (b.kind === "link") return "הודעה עם קישור";
  if (b.kind === "text") return "הודעת טקסט";
  if (b.photos?.length) return `${b.photos.length === 1 ? "תמונה אחת" : `${b.photos.length} תמונות`} שבחרת`;
  return `עד ${QUICK_LIMITS.topicPhotos} תמונות: ${b.topic ? topicLabel(b.topic) : "קטגוריה"}`;
}

/** What the screens know about thumbnails: signed previews of uploaded files and the first photo of each category. */
export type PreviewSources = { storagePreviews: Readonly<Record<string, string>>; topicFirst: Readonly<Record<string, string | null>> };

/** The address a screen can show for one file (a site file is a path, it works on the site's own domain). */
export function mediaPreview(ref: MediaRef | undefined, storagePreviews: Readonly<Record<string, string>>): string | null {
  if (!ref) return null;
  if (ref.type === "site") return ref.path;
  if (ref.type === "url") return ref.url;
  return storagePreviews[ref.path] ?? null;
}

/** The thumbnail of a button: its picture, the first of its own photos, or the first photo of its category. A video has none. */
export function buttonPreview(b: QuickButton, src: PreviewSources): string | null {
  if (b.kind === "image") return mediaPreview(b.media, src.storagePreviews);
  if (b.kind === "photos") {
    if (b.photos?.length) return mediaPreview(b.photos[0], src.storagePreviews);
    return b.topic ? (src.topicFirst[b.topic] ?? null) : null;
  }
  return null;
}

/** Everything the screens of the buttons need in one read (the server builds it, the screens only show it). */
export type QuickButtonsState = {
  buttons: QuickButton[];
  /** Storage path -> an address the admin screen can show (through the site's own /media proxy). */
  storagePreviews: Record<string, string>;
  /** Category -> its first photo (the thumbnail of a category button). */
  topicFirst: Record<string, string | null>;
  /** Category -> how many photos it has right now (at most ten, what a press sends). */
  topicCounts: Record<string, number>;
};

// ---- sending ------------------------------------------------------------------------------------------------------

export type SendStep = { type: "image" | "video" | "text"; media?: MediaRef; caption?: string; text?: string };

/** The text of a link button: her sentence, then the address on its own line (the address is not written twice). */
export function buildLinkMessage(b: Pick<QuickButton, "url" | "text">): string {
  const url = b.url ?? "";
  const text = (b.text ?? "").trim();
  if (!url) return text;
  if (!text) return url;
  return text.includes(url) ? text : `${text}\n${url}`;
}

/**
 * Joins lists of photo addresses (the photos she chose for a category, the pages' galleries, the files shipped with the site)
 * into ONE list: only https jpg / png addresses, each address once, the first list first, at most `limit`.
 */
export function mergePhotoLists(lists: ReadonlyArray<ReadonlyArray<string>>, limit: number = QUICK_LIMITS.topicPhotos): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const u of list) {
      if (!isImageHttpsUrl(u) || seen.has(u)) continue;
      seen.add(u);
      out.push(u);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/**
 * Mixes several photo lists into ONE list by turns: the first photo of every list, then the second of every list, and so on
 * (a "photos of every category" button). Only https jpg / png addresses, each address once (a photo that sits in two lists is
 * taken from the first list it appears in), a list that runs out is skipped, at most `limit`.
 */
export function interleavePhotoLists(lists: ReadonlyArray<ReadonlyArray<string>>, limit: number = QUICK_LIMITS.topicPhotos): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const longest = lists.reduce((n, l) => Math.max(n, l.length), 0);
  for (let i = 0; i < longest; i++) {
    for (const list of lists) {
      const u = list[i];
      if (u === undefined || !isImageHttpsUrl(u) || seen.has(u)) continue;
      seen.add(u);
      out.push(u);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/**
 * What one press sends, in order. `topicPhotoUrls` are the https photos of the button's category (the caller reads them
 * from the site's photo sets and galleries). Photos: her own list when she chose one, else up to 10 of the category. Every
 * photo is its own image message and only the first carries the caption. Returns {error} (Hebrew) when there is nothing to send.
 */
export function planQuickSend(b: QuickButton, topicPhotoUrls: readonly string[] = []): { steps: SendStep[] } | { error: string } {
  if (b.kind === "image") {
    if (!b.media) return { error: "לכפתור הזה אין תמונה" };
    return { steps: [{ type: "image", media: b.media, ...(b.caption ? { caption: b.caption } : {}) }] };
  }
  if (b.kind === "video") {
    if (!b.media) return { error: "לכפתור הזה אין סרטון" };
    return { steps: [{ type: "video", media: b.media, ...(b.caption ? { caption: b.caption } : {}) }] };
  }
  if (b.kind === "photos") {
    const refs: MediaRef[] = b.photos?.length
      ? b.photos.slice(0, QUICK_LIMITS.customPhotos)
      : mergePhotoLists([topicPhotoUrls], QUICK_LIMITS.topicPhotos).map((url) => ({ type: "url" as const, url }));
    if (!refs.length) return { error: b.topic ? "אין כרגע תמונות בקטגוריה הזו. אפשר לבחור תמונות משלך בניהול הכפתורים" : "לכפתור הזה אין תמונות" };
    return { steps: refs.map((media, i) => ({ type: "image" as const, media, ...(i === 0 && b.caption ? { caption: b.caption } : {}) })) };
  }
  if (b.kind === "link") {
    const text = buildLinkMessage(b);
    return text ? { steps: [{ type: "text", text }] } : { error: "לכפתור הזה אין קישור" };
  }
  const text = (b.text ?? "").trim();
  return text ? { steps: [{ type: "text", text }] } : { error: "לכפתור הזה אין טקסט" };
}

/** Turns a media reference into an https address. `sign` signs a storage path (the caller's storage client does that). */
export async function resolveMediaUrl(ref: MediaRef, siteOrigin: string, sign: (storagePath: string) => Promise<string>): Promise<string> {
  if (ref.type === "url") return ref.url;
  if (ref.type === "site") return `${siteOrigin.replace(/\/+$/, "")}${ref.path}`;
  return sign(ref.path);
}

/** A step ready to send: the server has resolved the address (signed, made absolute) and the browser only sends it, in order. */
export type PreparedStep = { type: "image" | "video" | "text"; url?: string; caption?: string; text?: string; filename?: string; mime?: string };

const MIME_BY_EXT: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", mp4: "video/mp4", "3gp": "video/3gpp" };

/** File name and mime type of a picture / video from its address or storage path (a given name wins for the file name). */
export function mediaInfo(urlOrPath: string, name?: string): { filename: string; mime: string } {
  const path = urlOrPath.startsWith("http") ? pathOf(urlOrPath) : urlOrPath.split("?")[0];
  const last = decodeSafe(path.split("/").pop() ?? "") || "file";
  const ext = (last.split(".").pop() ?? "").toLowerCase();
  return { filename: (name ?? "").trim().slice(0, 120) || last, mime: MIME_BY_EXT[ext] ?? "application/octet-stream" };
}

function decodeSafe(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

const MB_SIZE = 1024 * 1024;

/**
 * A check of one step BEFORE anything is sent (the size we know from the upload): a video over 16MB or a picture over 5MB is
 * refused by WhatsApp, so say it in Hebrew first. Returns null when the step is fine or the size is not known.
 */
export function checkStepMedia(kind: "image" | "video", ref: MediaRef): string | null {
  const size = ref.type === "storage" ? ref.size : undefined;
  if (!size) return null;
  if (kind === "video" && size > QUICK_LIMITS.videoBytes) {
    return `הסרטון גדול מדי לוואטסאפ (${(size / MB_SIZE).toFixed(1)}MB). אפשר לשלוח עד 16MB`;
  }
  if (kind === "image" && size > QUICK_LIMITS.imageBytes) {
    return `התמונה גדולה מדי לוואטסאפ (${(size / MB_SIZE).toFixed(1)}MB). אפשר לשלוח עד 5MB`;
  }
  return null;
}

/** What went out, in a few Hebrew words for the toast ("10 תמונות", "סרטון"). */
export function sentSummary(steps: ReadonlyArray<{ type: "image" | "video" | "text" }>): string {
  const images = steps.filter((s) => s.type === "image").length;
  const videos = steps.filter((s) => s.type === "video").length;
  const parts: string[] = [];
  if (images) parts.push(images === 1 ? "תמונה אחת" : `${images} תמונות`);
  if (videos) parts.push(videos === 1 ? "סרטון" : `${videos} סרטונים`);
  if (!parts.length) return "ההודעה";
  return parts.join(" ו");
}

/** The message after a send that stopped: how many went out and why it stopped. */
export function sendFailureText(sent: number, total: number, reason: string): string {
  const why = reason.trim() || "השליחה נכשלה";
  if (total <= 1 || sent === 0) return why;
  return `נשלחו ${sent} מתוך ${total} הודעות, ואז נעצר: ${why}`;
}

export type SendRun = { sent: number; total: number; error: string | null };

/**
 * Sends the steps one after the other with a short pause between two of them, and STOPS at the first failure (so the order
 * is kept and nothing goes out after a message that did not). `sendOne` does the real sending (the caller's server call).
 * The returned `error` is the Hebrew text for the screen (it already says how many went out). Never throws.
 */
export async function runSendSteps<S>(
  steps: readonly S[],
  sendOne: (step: S, index: number) => Promise<void>,
  opts: {
    gapMs?: number;
    sleep?: (ms: number) => Promise<void>;
    onProgress?: (sent: number, total: number) => void;
    errorText?: (e: unknown) => string;
  } = {},
): Promise<SendRun> {
  const gap = opts.gapMs ?? QUICK_LIMITS.photoGapMs;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const total = steps.length;
  let sent = 0;
  for (let i = 0; i < total; i++) {
    if (i > 0 && gap > 0) await sleep(gap);
    try {
      await sendOne(steps[i], i);
    } catch (e) {
      const reason = opts.errorText ? opts.errorText(e) : e instanceof Error ? e.message : "";
      return { sent, total, error: sendFailureText(sent, total, reason) };
    }
    sent++;
    opts.onProgress?.(sent, total);
  }
  return { sent, total, error: null };
}

// ---- uploads ------------------------------------------------------------------------------------------------------

const MB = 1024 * 1024;

/**
 * Checks a file before it is uploaded for a button. Returns a Hebrew error, or null when the file can be used.
 * Photos / images: jpg or png up to 5MB. Video: mp4 (or 3gp) up to 16MB, the limit of WhatsApp.
 */
export function checkQuickUpload(input: { kind: "image" | "video"; mime: string; size: number; fileName?: string }): string | null {
  const mime = (input.mime || "").toLowerCase();
  const name = input.fileName ?? "";
  if (input.size <= 0) return "הקובץ ריק";
  if (input.kind === "image") {
    const okType = mime === "image/jpeg" || mime === "image/png" || (!mime && IMAGE_EXT.test(name));
    if (!okType) return "וואטסאפ מקבלת כתמונה רק קובץ jpg או png";
    if (input.size > QUICK_LIMITS.imageBytes) return `התמונה גדולה מדי (${(input.size / MB).toFixed(1)}MB). וואטסאפ מקבלת תמונה עד 5MB`;
    return null;
  }
  const okType = mime === "video/mp4" || mime === "video/3gpp" || (!mime && VIDEO_EXT.test(name));
  if (!okType) return "וואטסאפ מקבלת סרטון רק בפורמט mp4";
  if (input.size > QUICK_LIMITS.videoBytes) {
    return `הסרטון גדול מדי לוואטסאפ (${(input.size / MB).toFixed(1)}MB). אפשר לשלוח עד 16MB. כדאי לכווץ אותו ולהעלות שוב`;
  }
  return null;
}

/** The file extension to store a checked upload under. */
export function uploadExt(kind: "image" | "video", mime: string): string {
  const m = (mime || "").toLowerCase();
  if (kind === "video") return m === "video/3gpp" ? "3gp" : "mp4";
  return m === "image/png" ? "png" : "jpg";
}
