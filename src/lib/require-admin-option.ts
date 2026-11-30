// Route guard for ADMIN pages that belong to a switch of the options center (see site-options.ts).
// Same idea as requireOption, but the owner who opens the address while the switch is off lands in the options center
// (where she can turn it on) instead of on the public home page.
import { redirect } from "@tanstack/react-router";
import { getSiteOptions } from "./site-options.functions";
import { isOptionOn, type OptionsMap } from "./site-options";

export async function requireAdminOption(key: string): Promise<void> {
  let options: OptionsMap = {};
  try {
    options = await getSiteOptions();
  } catch {
    // Unreachable settings = defaults, same as everywhere else (a new admin page is off by default).
  }
  if (!isOptionOn(options, key)) throw redirect({ to: "/admin/options" });
}
