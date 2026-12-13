// Where a client gallery stands, from the columns the order already has (no DB change): used by the chips on the client
// cards (/admin/newborn-packages) and by the step screen of each gallery page, so both say the same thing.
export type GalleryCounts = { proofs: number; selected: number; edited: number };
export const EMPTY_GALLERY_COUNTS: GalleryCounts = { proofs: 0, selected: 0, edited: 0 };

export type GalleryStage = "empty" | "ready" | "sent" | "choosing" | "chosen" | "delivered";

export type GalleryProgressInput = {
  /** gallery_sent_at (link mailed) */
  sentAt?: string | null;
  /** gallery_opened_at (opened for the client from the hub) */
  openedAt?: string | null;
  /** client_viewed_at (first time the client opened her page) */
  viewedAt?: string | null;
  /** proofs_selected_at (final selection sent) */
  chosenAt?: string | null;
  deliveredAt?: string | null;
  /** max_proof_selections; null / undefined = no limit */
  maxSelections?: number | null;
  counts?: GalleryCounts | null;
};

export type GalleryChipTone = "ok" | "warn" | "info" | "muted";
export type GalleryChip = { text: string; tone: GalleryChipTone };

export type GalleryProgress = {
  stage: GalleryStage;
  stageLabel: string;
  /** "נבחרו 12 מתוך 20" / "נבחרו 12 (ללא הגבלה)", null when there are no proof photos */
  selectionText: string | null;
  chips: GalleryChip[];
  /** the step of the gallery screen to open first */
  defaultStep: GalleryStepKey;
};

export type GalleryStepKey = "upload" | "send" | "select" | "deliver";

export const GALLERY_STEP_LABEL: Record<GalleryStepKey, string> = {
  upload: "העלאה",
  send: "שליחה",
  select: "בחירה",
  deliver: "מסירה",
};
export const GALLERY_STEP_ORDER: GalleryStepKey[] = ["upload", "send", "select", "deliver"];

const STAGE_LABEL: Record<GalleryStage, string> = {
  empty: "אין תמונות עדיין",
  ready: "מוכנה לשליחה",
  sent: "נשלחה, עוד לא נפתחה",
  choosing: "הלקוחה בוחרת",
  chosen: "הלקוחה בחרה",
  delivered: "נמסרה",
};

export function galleryStage(i: GalleryProgressInput): GalleryStage {
  const c = i.counts ?? EMPTY_GALLERY_COUNTS;
  if (i.deliveredAt || c.edited > 0) return "delivered";
  if (i.chosenAt) return "chosen";
  const sent = !!(i.sentAt || i.openedAt);
  if (sent && (i.viewedAt || c.selected > 0)) return "choosing";
  if (sent) return "sent";
  if (c.proofs > 0) return "ready";
  return "empty";
}

export function selectionText(max: number | null | undefined, counts: GalleryCounts | null | undefined): string | null {
  const c = counts ?? EMPTY_GALLERY_COUNTS;
  if (c.proofs <= 0) return null;
  return max != null && max > 0 ? `נבחרו ${c.selected} מתוך ${max}` : `נבחרו ${c.selected} (ללא הגבלה)`;
}

export function galleryProgress(i: GalleryProgressInput): GalleryProgress {
  const c = i.counts ?? EMPTY_GALLERY_COUNTS;
  const stage = galleryStage(i);
  const sel = selectionText(i.maxSelections, i.counts);
  const chips: GalleryChip[] = [];
  const stageTone: Record<GalleryStage, GalleryChipTone> = {
    empty: "muted",
    ready: "info",
    sent: "info",
    choosing: "warn",
    chosen: "ok",
    delivered: "ok",
  };
  chips.push({ text: STAGE_LABEL[stage], tone: stageTone[stage] });
  if (sel) {
    const over = i.maxSelections != null && i.maxSelections > 0 && c.selected > i.maxSelections;
    chips.push({ text: over ? `${sel} · יותר מהמגבלה` : sel, tone: over ? "warn" : c.selected > 0 ? "ok" : "muted" });
  }
  if (c.proofs > 0) chips.push({ text: `${c.proofs} תמונות לבחירה`, tone: "muted" });
  if (i.viewedAt && stage !== "delivered") chips.push({ text: "נפתחה", tone: "muted" });
  if (c.proofs > 0 && !i.chosenAt && c.selected > 0 && stage === "choosing") chips.push({ text: "בחירה זמנית, עוד לא נשלחה", tone: "warn" });
  const defaultStep: GalleryStepKey =
    stage === "empty" ? "upload" : stage === "ready" ? "send" : stage === "delivered" ? "deliver" : "select";
  return { stage, stageLabel: STAGE_LABEL[stage], selectionText: sel, chips, defaultStep };
}
