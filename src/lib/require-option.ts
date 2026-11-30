// Route guard for pages that belong to a switch of the options center (see site-options.ts).
// Used as `beforeLoad: () => requireOption("site_collages")`: while the option is off the visitor lands on the home page.
import { redirect } from "@tanstack/react-router";
import { getSiteOptions } from "./site-options.functions";
import { isOptionOn, type OptionsMap } from "./site-options";

export async function requireOption(key: string): Promise<void> {
  let options: OptionsMap = {};
  try {
    options = await getSiteOptions();
  } catch {
    // Unreachable settings = defaults, same as everywhere else.
  }
  if (!isOptionOn(options, key)) throw redirect({ to: "/" });
}
