// Route guard for a part of the lifestyle-house feature: off (own switch or the master switch) = the visitor lands on the home page.
import { redirect } from "@tanstack/react-router";
import { getSiteOptions } from "./site-options.functions";
import type { OptionsMap } from "./site-options";
import { lifestyleOn, type LifestylePart } from "./lifestyle-home";

export async function requireLifestyle(part: LifestylePart): Promise<void> {
  let options: OptionsMap = {};
  try {
    options = await getSiteOptions();
  } catch {
    // unreachable settings = defaults (all on)
  }
  if (!lifestyleOn(options, part)) throw redirect({ to: "/" });
}
