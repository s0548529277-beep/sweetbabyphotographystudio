import { createFileRoute } from "@tanstack/react-router";
import { InfoPageShell, InfoSections } from "@/components/InfoPageShell";
import { REGULATIONS_INTRO, REGULATIONS_SECTIONS } from "@/lib/info-pages";
import { requireOption } from "@/lib/require-option";

const CANONICAL = "https://sweetbabyphoto.shop/website-regulations";
const TITLE = "תקנון האתר | Sweetbaby";
const DESCRIPTION = "תנאי השימוש באתר של סטודיו Sweetbaby. תנאי ההשכרה, התשלום והפרטיות מפורטים בעמוד התנאים וההגבלות.";

// Switched by the options center (site_regulations, off by default): while off the visitor lands on the home page.
export const Route = createFileRoute("/website-regulations")({
  beforeLoad: () => requireOption("site_regulations"),
  component: WebsiteRegulations,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: CANONICAL },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "he_IL" },
    ],
    links: [{ rel: "canonical", href: CANONICAL }],
  }),
});

function WebsiteRegulations() {
  return (
    <InfoPageShell
      eyebrow="Website Terms"
      title={
        <>
          תקנון <span className="italic text-peach-deep">האתר</span>
        </>
      }
      intro={REGULATIONS_INTRO}
    >
      <InfoSections sections={REGULATIONS_SECTIONS} />
    </InfoPageShell>
  );
}
