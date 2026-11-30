import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Info, RotateCcw, Save, SlidersHorizontal, ToggleRight, ToggleLeft, PencilLine } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { resetSiteOptions, saveSiteOptions } from "@/lib/site-options.functions";
import { ALL_OPTION_ITEMS, OPTION_GROUPS, isOptionOn, type OptionsMap } from "@/lib/site-options";
import { SITE_OPTIONS_QUERY_KEY, useSiteOptions } from "@/lib/use-site-options";
import { heError } from "@/lib/he-errors";
import { AdminPageHeader, AdminCard, StatTile } from "@/components/admin/AdminUI";

export const Route = createFileRoute("/_authenticated/admin/options")({
  head: () => ({ meta: [{ title: "מרכז אפשרויות | ניהול" }] }),
  component: OptionsAdmin,
});

/** Every option with its current value (saved, or the default when nothing was saved). */
function resolved(options: OptionsMap): OptionsMap {
  const out: OptionsMap = {};
  for (const it of ALL_OPTION_ITEMS) out[it.key] = isOptionOn(options, it.key);
  return out;
}

function OptionsAdmin() {
  const qc = useQueryClient();
  const { options: saved, isLoading } = useSiteOptions();
  const runSave = useServerFn(saveSiteOptions);
  const runReset = useServerFn(resetSiteOptions);
  const [draft, setDraft] = useState<OptionsMap | null>(null);
  const [busy, setBusy] = useState(false);

  // Start from what is saved; once the user touches a switch the draft is theirs until saved or discarded.
  useEffect(() => {
    if (!isLoading && draft === null) setDraft(resolved(saved));
  }, [isLoading, saved, draft]);

  if (isLoading || !draft) return <Skeleton className="h-64 w-full rounded-3xl" />;

  const base = resolved(saved);
  const dirty = ALL_OPTION_ITEMS.some((it) => draft[it.key] !== base[it.key]);

  const save = async () => {
    setBusy(true);
    try {
      const res = await runSave({ data: { options: draft } });
      qc.setQueryData(SITE_OPTIONS_QUERY_KEY, res.options);
      setDraft(resolved(res.options));
      toast.success("האפשרויות נשמרו");
    } catch (e: any) {
      toast.error(heError(e?.message) || "השמירה נכשלה");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!confirm("כל האפשרויות יחזרו למצב ההתחלתי. להמשיך?")) return;
    setBusy(true);
    try {
      await runReset({});
      qc.setQueryData(SITE_OPTIONS_QUERY_KEY, {});
      setDraft(resolved({}));
      toast.success("האפשרויות חזרו למצב ההתחלתי");
    } catch (e: any) {
      toast.error(heError(e?.message) || "האיפוס נכשל");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-24">
      <AdminPageHeader
        icon={SlidersHorizontal}
        eyebrow="הגדרות"
        title="מרכז אפשרויות"
        description="מדליקים ומכבים יכולות של האתר והניהול. שום דבר לא נמחק כשמכבים, וכשמדליקים הכול חוזר כמו שהיה. השינוי נכנס לתוקף אחרי לחיצה על שמירה."
      />

      <div className="grid grid-cols-3 gap-3">
        <StatTile
          label="דולקות"
          value={ALL_OPTION_ITEMS.filter((it) => draft[it.key]).length}
          icon={ToggleRight}
          tone="good"
        />
        <StatTile label="כבויות" value={ALL_OPTION_ITEMS.filter((it) => it.status !== "soon" && !draft[it.key]).length} icon={ToggleLeft} />
        <StatTile
          label="לא נשמרו"
          value={ALL_OPTION_ITEMS.filter((it) => draft[it.key] !== base[it.key]).length}
          icon={PencilLine}
          tone={dirty ? "warn" : "default"}
        />
      </div>

      {OPTION_GROUPS.map((g) => {
        const onCount = g.items.filter((it) => draft[it.key]).length;
        return (
          <AdminCard
            key={g.id}
            title={g.title}
            description={g.description}
            actions={
              <Badge variant="secondary">
                {onCount} מתוך {g.items.filter((it) => it.status !== "soon").length} דולקות
              </Badge>
            }
          >
            <div className="-mt-1 divide-y divide-primary/10">
              {g.items.map((it) => {
                const on = !!draft[it.key];
                // "soon" = announced but not built: greyed, honest label, cannot be switched (isOptionOn is always false for it).
                const soon = it.status === "soon";
                const changed = on !== base[it.key];
                return (
                  <div key={it.key}>
                    <label className={`flex items-start gap-3 py-3.5 ${soon ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                      <Switch
                        className="mt-0.5"
                        checked={on}
                        disabled={soon}
                        onCheckedChange={(v) => setDraft((d) => ({ ...(d ?? {}), [it.key]: v }))}
                        aria-label={it.label}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          {it.label}
                          {soon ? (
                            <Badge variant="secondary">בפיתוח</Badge>
                          ) : (
                            <Badge variant={on ? "default" : "outline"}>{on ? "דולק" : "כבוי"}</Badge>
                          )}
                          {changed ? <span className="text-xs text-amber-700">לא נשמר</span> : null}
                        </span>
                        <span className="block text-sm text-forest/70">{it.hint}</span>
                      </span>
                    </label>
                    {it.explain ? (
                      <details className="mb-3 ms-12 rounded-2xl border border-primary/10 bg-cream/50 p-3.5 text-sm">
                        <summary className="flex cursor-pointer items-center gap-1.5 font-medium">
                          <Info className="h-3.5 w-3.5" /> מה זה ואיך זה עובד
                        </summary>
                        <ul className="mt-2 list-disc space-y-1.5 ps-5 text-forest/70">
                          {it.explain.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </AdminCard>
        );
      })}

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-3xl border border-primary/10 bg-card/95 p-3 shadow-lg backdrop-blur">
        <Button onClick={save} disabled={!dirty || busy} className="gap-2">
          <Save className="h-4 w-4" /> שמירה
        </Button>
        <Button variant="outline" onClick={() => setDraft(resolved(saved))} disabled={!dirty || busy}>
          ביטול שינויים
        </Button>
        <Button variant="ghost" onClick={reset} disabled={busy} className="ms-auto gap-2 text-forest/70">
          <RotateCcw className="h-4 w-4" /> חזרה להתחלה
        </Button>
        <span className="w-full text-xs text-forest/60 sm:w-auto">{dirty ? "יש שינויים שלא נשמרו" : "הכול שמור"}</span>
      </div>
    </div>
  );
}
