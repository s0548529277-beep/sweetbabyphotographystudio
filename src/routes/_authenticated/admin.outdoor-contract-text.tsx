// "חוזה צילומי חוץ" — Michal's PDF contract for outdoor shoots, the same document and the same editor as on
// michalsiboni.co.il (quick-fill panel, edit mode, permanent template, original wording, PDF download).
// A client card of the unified clients page opens it with her details already filled in (search params).
import { createFileRoute } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminUI";
import { PdfContractEditor, type PdfContractCfg } from "@/components/admin/PdfContractEditor";
import { OUTDOOR_PDF_CONTRACT_BODIES, OUTDOOR_PDF_DEFAULT_FIELDS } from "@/lib/outdoor-pdf-contract";
import type { PdfContractFields } from "@/lib/pdf-contract";

const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500&family=Montserrat:wght@300;400;500&family=Rubik:wght@300;400;500&display=swap";

const PREFILL_KEYS = ["name", "date", "time", "pkg", "photos", "price", "deposit", "location", "duration"] as const;
type PrefillKey = (typeof PREFILL_KEYS)[number];
type Search = Partial<Record<PrefillKey, string>>;

const BASE_CFG: Omit<PdfContractCfg, "prefill"> = {
  bodies: OUTDOOR_PDF_CONTRACT_BODIES,
  defaults: OUTDOOR_PDF_DEFAULT_FIELDS,
  draftKey: "sb-outdoor-pdf-contract-draft-v1",
  fieldKeys: ["name", "date", "day", "time", "location", "duration", "pkg", "photos", "price", "extra", "deposit"],
  pdfName: "חוזה צילומי חוץ",
};

export const Route = createFileRoute("/_authenticated/admin/outdoor-contract-text")({
  head: () => ({
    meta: [{ title: "חוזה צילומי חוץ" }, { name: "robots", content: "noindex,nofollow" }],
    links: [{ rel: "stylesheet", href: FONTS_URL }],
  }),
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    for (const k of PREFILL_KEYS) {
      const v = s[k];
      if (typeof v === "string" || typeof v === "number") out[k] = String(v).slice(0, 200);
    }
    return out;
  },
  component: OutdoorContractPage,
});

function OutdoorContractPage() {
  const search = Route.useSearch();
  const prefill: Partial<PdfContractFields> = {};
  for (const k of PREFILL_KEYS) if (search[k]) prefill[k] = search[k];
  const cfg: PdfContractCfg = { ...BASE_CFG, prefill };
  // A different client (other search params) must start the editor again from her own details.
  const key = JSON.stringify(prefill);
  return (
    <div className="space-y-4">
      <AdminPageHeader
        icon={FileText}
        eyebrow="חוזים"
        title="חוזה צילומי חוץ"
        description="מילוי הפרטים, עריכת הנוסח אם צריך, והורדה כ-PDF לשליחה ללקוחה."
      />
      <PdfContractEditor key={key} cfg={cfg} />
    </div>
  );
}
