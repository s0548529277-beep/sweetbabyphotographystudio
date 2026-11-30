import { createFileRoute } from "@tanstack/react-router";
import { InfoPageShell, InfoSections } from "@/components/InfoPageShell";
import { ACCESSIBILITY_INTRO, ACCESSIBILITY_SECTIONS } from "@/lib/info-pages";
import { requireOption } from "@/lib/require-option";

const CANONICAL = "https://sweetbabyphoto.shop/accessibility-statement";
const TITLE = "הצהרת נגישות | Sweetbaby";
const DESCRIPTION = "הצהרת הנגישות של סטודיו Sweetbaby: מה האתר מציע, מגבלות ידועות ואיך פונים אלינו בנושא נגישות.";

// Switched by the options center (site_accessibility_statement, off by default): while off the visitor lands on the home page.
export const Route = createFileRoute("/accessibility-statement")({
  beforeLoad: () => requireOption("site_accessibility_statement"),
  component: AccessibilityStatement,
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

function AccessibilityStatement() {
  return (
    <InfoPageShell
      eyebrow="Accessibility"
      title={
        <>
          הצהרת <span className="italic text-peach-deep">נגישות</span>
        </>
      }
      intro={ACCESSIBILITY_INTRO}
    >
      <InfoSections sections={ACCESSIBILITY_SECTIONS} />
    </InfoPageShell>
  );
}
