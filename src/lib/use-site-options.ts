// Client hook for the options center. While loading (or on an error) every option follows its default, so a slow
// request never shows something that is switched off by default (the collage card) and never hides what is on by default.
import { useQuery } from "@tanstack/react-query";
import { getSiteOptions } from "./site-options.functions";
import { isOptionOn, type OptionsMap } from "./site-options";

export const SITE_OPTIONS_QUERY_KEY = ["site-options"] as const;

export function useSiteOptions() {
  const q = useQuery({
    queryKey: SITE_OPTIONS_QUERY_KEY,
    queryFn: () => getSiteOptions(),
    staleTime: 60_000,
    retry: 1,
  });
  const options: OptionsMap = q.data ?? {};
  return { options, isLoading: q.isLoading, on: (key: string) => isOptionOn(options, key) };
}
