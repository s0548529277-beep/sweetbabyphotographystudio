// A newborn order that could not be pushed to the other site (owner, 2026-12-16: the only order made on the photographer site never
// reached the studio and nothing said so). The database logs every push in sync_push_log and tries a failed one again up to three
// times (function sync_push_watchdog, every 10 minutes). What is still failing after the third try ends up here as ONE mail to the
// owner. Pure and dependency-free, shared by the studio job and the tests (the photographer site has its own copy in its daily brief).

export type SyncFailureRow = {
  id: number | string;
  order_id: string | null;
  op: string | null;
  attempts: number | null;
  last_error: string | null;
  created_at: string;
};

/** Which direction the failed pushes went, for the sentence in the mail. */
export type SyncDirection = "studio_to_photographer" | "photographer_to_studio";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function syncAlertSubject(rows: SyncFailureRow[], dir: SyncDirection): string {
  const where = dir === "studio_to_photographer" ? "לאתר הצלמת" : "לאתר הסטודיו";
  return rows.length === 1 ? `⚠️ הזמנת ניו בורן לא הועברה ${where}` : `⚠️ ${rows.length} הזמנות ניו בורן לא הועברו ${where}`;
}

export function renderSyncAlertHtml(rows: SyncFailureRow[], dir: SyncDirection, hebrewDay: (iso: string) => string): string {
  const where = dir === "studio_to_photographer" ? "אתר הצלמת" : "אתר הסטודיו";
  const items = rows
    .map((r) => {
      const what = r.op === "delete" ? "מחיקה של הזמנה" : "הזמנה או עדכון של הזמנה";
      const id = r.order_id ? ` (מזהה ${esc(String(r.order_id).slice(0, 8))})` : "";
      const err = r.last_error ? `<div style="color:#8a6d5a;font-size:13px">הסיבה: ${esc(r.last_error)}</div>` : "";
      return `<li style="margin:0 0 10px">${what}${id}, ${esc(hebrewDay(r.created_at))}, אחרי ${Number(r.attempts ?? 1)} ניסיונות${err}</li>`;
    })
    .join("");
  return `<div dir="rtl" style="direction:rtl;text-align:right;font-family:Arial,sans-serif;max-width:620px;margin:auto">
<p style="font-size:16px;margin:0 0 12px">הסנכרון עם ${where} לא הצליח, גם אחרי שלושה ניסיונות:</p>
<ul style="padding:0 18px 0 0;margin:0 0 14px">${items}</ul>
<p style="margin:0">ההזמנה עצמה שמורה באתר שבו נוצרה. כדי שתופיע גם באתר השני יש לבקש מ-Claude להריץ סנכרון חד-פעמי.</p>
</div>`;
}
