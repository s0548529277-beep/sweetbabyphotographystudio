// Renders its children only while that part of the lifestyle-house feature is on (master switch AND its own switch).
// `whileLoading`: keep rendering while the settings load (for server-rendered pieces such as the home-page link); default = nothing until loaded.
import type { ReactNode } from "react";
import { useSiteOptions } from "@/lib/use-site-options";
import { lifestyleOn, type LifestylePart } from "@/lib/lifestyle-home";

export function useLifestyleOn(part: LifestylePart): { on: boolean; isLoading: boolean } {
  const { options, isLoading } = useSiteOptions();
  return { on: lifestyleOn(options, part), isLoading };
}

export function LifestyleGate({ part, children, whileLoading = false }: { part: LifestylePart; children: ReactNode; whileLoading?: boolean }) {
  const { on, isLoading } = useLifestyleOn(part);
  if (isLoading) return whileLoading ? <>{children}</> : null;
  return on ? <>{children}</> : null;
}
