// Step "בחירה" of a gallery: what the client did so far (opened, picked N of X, final or temporary) and her notes.
import { MessageSquareText } from "lucide-react";
import { AdminCard } from "@/components/admin/AdminUI";
import { formatDateIL } from "@/lib/client-management";
import { galleryProgress, type GalleryCounts } from "@/lib/gallery-progress";

type Img = { id: string; kind: string; selected: boolean; file_name?: string | null; client_note?: string | null };

const TONE = {
  ok: "bg-forest/10 text-forest",
  warn: "bg-amber-100 text-amber-900",
  info: "bg-blush/50 text-primary",
  muted: "bg-muted text-muted-foreground",
} as const;

export function GalleryChipRow({ chips }: { chips: { text: string; tone: keyof typeof TONE }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-1.5">
      {chips.map((c, i) => (
        <span key={`${i}:${c.text}`} className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${TONE[c.tone]}`}>
          {c.text}
        </span>
      ))}
    </div>
  );
}

export function GallerySelectionSummary({
  order,
  images,
}: {
  order: { gallery_sent_at?: string | null; gallery_opened_at?: string | null; client_viewed_at?: string | null; proofs_selected_at?: string | null; delivered_at?: string | null; max_proof_selections?: number | null };
  images: Img[];
}) {
  const proofs = images.filter((i) => i.kind === "proof");
  const counts: GalleryCounts = {
    proofs: proofs.length,
    selected: proofs.filter((i) => i.selected).length,
    edited: images.filter((i) => i.kind === "edited").length,
  };
  const p = galleryProgress({
    sentAt: order.gallery_sent_at,
    openedAt: order.gallery_opened_at,
    viewedAt: order.client_viewed_at,
    chosenAt: order.proofs_selected_at,
    deliveredAt: order.delivered_at,
    maxSelections: order.max_proof_selections,
    counts,
  });
  const notes = proofs.filter((i) => i.client_note && i.client_note.trim());
  const rows: { label: string; value: string }[] = [
    { label: "נשלחה ללקוחה", value: order.gallery_sent_at ? formatDateIL(order.gallery_sent_at.slice(0, 10)) : "עוד לא" },
    { label: "נפתחה על ידה", value: order.client_viewed_at ? formatDateIL(order.client_viewed_at.slice(0, 10)) : "עוד לא" },
    { label: "בחירה סופית", value: order.proofs_selected_at ? formatDateIL(order.proofs_selected_at.slice(0, 10)) : "עוד לא נשלחה" },
  ];
  return (
    <AdminCard title="מצב הבחירה">
      <GalleryChipRow chips={p.chips} />
      {counts.proofs === 0 ? (
        <p className="text-sm text-muted-foreground">עוד לא הועלו תמונות לבחירה. מעלים אותן בשלב "העלאה".</p>
      ) : (
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          {rows.map((r) => (
            <div key={r.label} className="rounded-xl bg-cream/60 px-3 py-2">
              <dt className="text-xs text-muted-foreground">{r.label}</dt>
              <dd className="font-medium text-primary">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {counts.proofs > 0 && !order.proofs_selected_at && counts.selected > 0 && (
        <p className="mt-3 text-sm text-amber-900">בחירה זמנית: {p.selectionText}. עדיין לא נשלחה בחירה סופית.</p>
      )}
      {notes.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-medium text-primary">
            <MessageSquareText className="h-4 w-4" /> הערות הלקוחה על תמונות ({notes.length})
          </h4>
          <ul className="space-y-1.5 text-sm">
            {notes.map((n) => (
              <li key={n.id} className="rounded-lg bg-blush/30 px-3 py-1.5">
                <span className="text-xs text-muted-foreground">{n.file_name || "תמונה"}: </span>
                {n.client_note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </AdminCard>
  );
}
