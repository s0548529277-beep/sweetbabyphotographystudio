// Lead scoring on the admin pages (option "admin_lead_scoring", OFF by default): the hot / warm / cold badge of a lead
// and the card with the editable rules. The calculation itself is pure (src/lib/lead-score.ts).
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Flame, RotateCcw, Save } from "lucide-react";
import { AdminCard } from "@/components/admin/AdminUI";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLeadScoreWeights, resetLeadScoreWeightsFn, saveLeadScoreWeightsFn } from "@/lib/lead-score.functions";
import {
  DEFAULT_WEIGHTS,
  TIER_LABEL,
  WEIGHT_FIELDS,
  WEIGHT_GROUP_TITLE,
  countTiers,
  sanitizeWeights,
  scoreLead,
  type LeadTier,
  type ScorableLead,
  type ScoreWeights,
  type WeightField,
} from "@/lib/lead-score";
import { useSiteOptions } from "@/lib/use-site-options";
import { heError } from "@/lib/he-errors";

const WEIGHTS_QUERY_KEY = ["lead-score-weights"] as const;

const TIER_CLASS: Record<LeadTier, string> = {
  hot: "bg-orange-100 text-orange-800 border-orange-300",
  warm: "bg-amber-50 text-amber-800 border-amber-200",
  cold: "bg-stone-100 text-stone-600 border-stone-200",
};

/** Whether the pages should show scoring, and the weights to use. While off or loading, `enabled` is false / weights are the defaults. */
export function useLeadScoring(): { enabled: boolean; weights: ScoreWeights } {
  const { on, isLoading } = useSiteOptions();
  const enabled = !isLoading && on("admin_lead_scoring");
  const fetchWeights = useServerFn(getLeadScoreWeights);
  const q = useQuery({
    queryKey: WEIGHTS_QUERY_KEY,
    queryFn: () => fetchWeights(),
    enabled,
    staleTime: 60_000,
    retry: 1,
  });
  return { enabled, weights: q.data ?? DEFAULT_WEIGHTS };
}

/** Small pill: "חם · 72". Nothing for a finished lead. The tooltip lists why. */
export function LeadScoreBadge({ lead, weights }: { lead: ScorableLead; weights: ScoreWeights }) {
  const { score, tier, reasons } = useMemo(() => scoreLead(lead, weights), [lead, weights]);
  if (!tier) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${TIER_CLASS[tier]}`}
      title={reasons.length ? `ניקוד ${score}: ${reasons.join(", ")}` : `ניקוד ${score}`}
    >
      {tier === "hot" && <Flame className="h-3 w-3" aria-hidden />}
      {TIER_LABEL[tier]} · {score}
    </span>
  );
}

type Draft = Record<string, string>;

const toDraft = (w: ScoreWeights): Draft => Object.fromEntries(Object.entries(w).map(([k, v]) => [k, String(v)]));

/** The editable rules (weights), stored in the settings table. Shown only while the option is on. */
export function LeadScoreCard({ leads }: { leads: ScorableLead[] }) {
  const qc = useQueryClient();
  const { enabled, weights } = useLeadScoring();
  const save = useServerFn(saveLeadScoreWeightsFn);
  const reset = useServerFn(resetLeadScoreWeightsFn);
  const [draft, setDraft] = useState<Draft>(() => toDraft(weights));

  // Follow the saved weights until the user starts typing (the draft is theirs until saved or reset).
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) setDraft(toDraft(weights));
  }, [weights, touched]);

  const counts = useMemo(() => countTiers(leads, weights), [leads, weights]);

  const saveMut = useMutation({
    mutationFn: () => save({ data: { weights: draft } }),
    onSuccess: (w) => {
      qc.setQueryData(WEIGHTS_QUERY_KEY, w);
      setDraft(toDraft(w));
      setTouched(false);
      toast.success("כללי הניקוד נשמרו");
    },
    onError: (e: any) => toast.error(heError(e?.message) || "השמירה נכשלה"),
  });
  const resetMut = useMutation({
    mutationFn: () => reset({}),
    onSuccess: (w) => {
      qc.setQueryData(WEIGHTS_QUERY_KEY, w);
      setDraft(toDraft(w));
      setTouched(false);
      toast.success("הכללים חזרו להתחלה");
    },
    onError: (e: any) => toast.error(heError(e?.message) || "האיפוס נכשל"),
  });

  if (!enabled) return null;

  const preview = sanitizeWeights(draft);
  const dirty = WEIGHT_FIELDS.some((f) => preview[f.key] !== weights[f.key]);
  const groups = (["source", "details", "timing", "limits"] as WeightField["group"][]).map((g) => ({
    id: g,
    title: WEIGHT_GROUP_TITLE[g],
    fields: WEIGHT_FIELDS.filter((f) => f.group === g),
  }));

  return (
    <AdminCard
      icon={Flame}
      title="כללי הניקוד של הלידים"
      description="כל ליד פתוח מקבל נקודות לפי הכללים כאן, ומתויג חם, פושר או קר. אפשר לשנות את המספרים."
      actions={
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(["hot", "warm", "cold"] as LeadTier[]).map((t) => (
            <span key={t} className={`rounded-full border px-2.5 py-1 ${TIER_CLASS[t]}`}>
              {TIER_LABEL[t]} {counts[t]}
            </span>
          ))}
        </div>
      }
    >
      <details>
        <summary className="cursor-pointer text-sm font-medium text-forest">עריכת הכללים</summary>
        <div className="mt-4 space-y-5">
          {groups.map((g) => (
            <div key={g.id}>
              <div className="mb-2 text-xs font-medium text-forest">{g.title}</div>
              <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                {g.fields.map((f) => (
                  <label key={f.key} className="flex items-center justify-between gap-3 rounded-2xl border border-primary/10 bg-cream/40 px-3 py-2">
                    <span className="min-w-0 text-sm">
                      {f.label}
                      <span className="block text-[11px] text-muted-foreground">{f.hint}</span>
                    </span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      dir="ltr"
                      className="h-9 w-20 shrink-0 text-center text-base sm:text-sm"
                      value={draft[f.key] ?? ""}
                      onChange={(e) => {
                        setTouched(true);
                        setDraft((d) => ({ ...d, [f.key]: e.target.value }));
                      }}
                      aria-label={f.label}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            ליד שנסגר (סגרה, לא רלוונטי, טופל) לא מקבל דירוג. הציון הוא בין 0 ל-100 ומחושב מחדש בכל פעם, בלי לשנות שום סטטוס.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="gap-2 rounded-full" disabled={!dirty || saveMut.isPending} onClick={() => saveMut.mutate()}>
              <Save className="h-4 w-4" /> שמירה
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={!dirty}
              onClick={() => {
                setTouched(false);
                setDraft(toDraft(weights));
              }}
            >
              ביטול שינויים
            </Button>
            <Button size="sm" variant="ghost" className="me-auto gap-2 rounded-full text-forest/70" disabled={resetMut.isPending} onClick={() => resetMut.mutate()}>
              <RotateCcw className="h-4 w-4" /> חזרה להתחלה
            </Button>
          </div>
        </div>
      </details>
    </AdminCard>
  );
}
