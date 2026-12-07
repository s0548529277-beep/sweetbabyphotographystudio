// Incoming WhatsApp messages of type "unsupported". Meta sends this type (with
// error 131051 "Message type unknown") when it will not pass the content of a
// message to the Cloud API at all. The payload carries only a marker:
//
//   { type: "unsupported", unsupported: { type: "album" | "unknown", raw_type: … },
//     errors: [{ code: 131051, title: "Message type unknown", … }] }
//
// There is NO text or file to show, so the old placeholder
// "[הודעה מסוג unsupported — עדיין לא נתמך בתצוגה]" said nothing useful.
//
// What the owner actually needs:
//  - "album": WhatsApp's header for a group of photos sent together. The photos
//    arrive a few seconds later as ordinary image messages (checked on real
//    deliveries), so the marker is dropped: no row, no alert, no reply.
//  - anything else ("unknown", …): the customer DID send something the site can
//    never see. Keep a clear note in the thread and mail the owner once, so she
//    can ask the customer to send it again as text, a photo or a voice note.
//
// Pure (no I/O) so it can be tested; the webhook only carries out the plan.

export type UnsupportedSource = {
  unsupported?: { type?: string; raw_type?: string };
  errors?: Array<{ code?: number | string; title?: string; error_data?: { details?: string } }>;
};

export type UnsupportedInfo = {
  /** What Meta says the message was: "album", "unknown", … */
  rawType: string;
  /** Meta error code (usually 131051), or null. */
  code: number | string | null;
  /** Meta's English explanation, or null. */
  details: string | null;
};

export type UnsupportedPlan =
  | { kind: "album" }
  | { kind: "unknown"; body: string; info: UnsupportedInfo };

export function readUnsupported(msg: UnsupportedSource): UnsupportedInfo {
  const rawType = (msg.unsupported?.type || msg.unsupported?.raw_type || "unknown").toString().toLowerCase();
  const err = msg.errors?.[0];
  return {
    rawType,
    code: err?.code ?? null,
    details: err?.error_data?.details ?? err?.title ?? null,
  };
}

/** The note shown in the conversation instead of the message content. */
export const UNSUPPORTED_NOTE =
  "⚠️ הלקוחה שלחה הודעה שוואטסאפ לא מעבירה לאתר (למשל סקר, צפייה חד-פעמית או סוג הודעה חדש), ולכן אי אפשר להציג את התוכן כאן. אפשר לענות לה ולבקש שתשלח שוב כטקסט, כתמונה או כהקלטה.";

export function planUnsupported(msg: UnsupportedSource): UnsupportedPlan {
  const info = readUnsupported(msg);
  if (info.rawType === "album") return { kind: "album" };
  return { kind: "unknown", body: UNSUPPORTED_NOTE, info };
}
