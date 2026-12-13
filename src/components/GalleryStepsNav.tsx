// The step screen of a client gallery (admin): upload -> send -> selection -> delivery, like ChikTime's 3-step strip.
// Only the content of the open step is shown, so the page is no longer one long scroll. Presentation only: which
// step is "done" and which one opens first come from lib/gallery-progress.ts.
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { GALLERY_STEP_LABEL, GALLERY_STEP_ORDER, type GalleryStepKey } from "@/lib/gallery-progress";

export type GalleryStepState = { key: GalleryStepKey; done: boolean; badge?: string | null };

export function GalleryStepsNav({
  steps,
  active,
  onChange,
}: {
  steps: GalleryStepState[];
  active: GalleryStepKey;
  onChange: (key: GalleryStepKey) => void;
}) {
  return (
    <nav aria-label="שלבי הגלריה" className="rounded-2xl border border-primary/15 bg-card p-2">
      <ol className="grid grid-cols-4 gap-1.5">
        {steps.map((s, i) => {
          const isActive = s.key === active;
          return (
            <li key={s.key} className="min-w-0">
              <button
                type="button"
                onClick={() => onChange(s.key)}
                aria-current={isActive ? "step" : undefined}
                className={`flex h-full min-h-[3.25rem] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center transition-colors ${
                  isActive ? "bg-primary text-primary-foreground" : "text-primary hover:bg-cream"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${
                      s.done
                        ? isActive
                          ? "bg-primary-foreground text-primary"
                          : "bg-forest text-white"
                        : isActive
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-primary/10 text-primary"
                    }`}
                  >
                    {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  <span className="text-sm font-medium">{GALLERY_STEP_LABEL[s.key]}</span>
                </span>
                {s.badge && <span className={`max-w-full truncate text-[11px] ${isActive ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{s.badge}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function GalleryStepsFooter({ active, onChange }: { active: GalleryStepKey; onChange: (key: GalleryStepKey) => void }) {
  const i = GALLERY_STEP_ORDER.indexOf(active);
  const prev = i > 0 ? GALLERY_STEP_ORDER[i - 1] : null;
  const next = i < GALLERY_STEP_ORDER.length - 1 ? GALLERY_STEP_ORDER[i + 1] : null;
  const scrollTop = () => {
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <div className="flex items-center justify-between gap-3 pt-2">
      {prev ? (
        <button
          type="button"
          onClick={() => {
            onChange(prev);
            scrollTop();
          }}
          className="inline-flex h-11 items-center gap-1.5 rounded-full border border-primary/15 bg-card px-5 text-sm text-primary hover:bg-cream"
        >
          <ChevronRight className="h-4 w-4" /> {GALLERY_STEP_LABEL[prev]}
        </button>
      ) : (
        <span />
      )}
      {next && (
        <button
          type="button"
          onClick={() => {
            onChange(next);
            scrollTop();
          }}
          className="inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-sm text-primary-foreground hover:opacity-90"
        >
          הבא: {GALLERY_STEP_LABEL[next]} <ChevronLeft className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
