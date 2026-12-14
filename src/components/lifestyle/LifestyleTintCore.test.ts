import { describe, expect, test } from "bun:test";
import {
  LIFESTYLE_TINT_CLASS,
  LIFESTYLE_TINT_STORAGE_KEY,
  isLifestyleTintExcluded,
  lifestyleTintBootScript,
} from "./LifestyleTintCore";

/** Runs the inline boot script against a fake page and returns whether it set the class. */
function runBoot(pathname: string, stored: string | null | "throws"): boolean {
  const classes = new Set<string>();
  const g = globalThis as any;
  const saved = { location: g.location, localStorage: g.localStorage, document: g.document };
  g.location = { pathname };
  g.localStorage = {
    getItem: (k: string) => {
      if (stored === "throws") throw new Error("blocked");
      return k === LIFESTYLE_TINT_STORAGE_KEY ? stored : null;
    },
  };
  g.document = { documentElement: { classList: { add: (c: string) => classes.add(c) } } };
  try {
    new Function(lifestyleTintBootScript())();
  } finally {
    g.location = saved.location;
    g.localStorage = saved.localStorage;
    g.document = saved.document;
  }
  return classes.has(LIFESTYLE_TINT_CLASS);
}

describe("lifestyle tint core", () => {
  test("the admin never gets the tint, public pages do", () => {
    expect(isLifestyleTintExcluded("/admin")).toBe(true);
    expect(isLifestyleTintExcluded("/admin/orders")).toBe(true);
    expect(isLifestyleTintExcluded("/admin/mail-chat")).toBe(true);
    expect(isLifestyleTintExcluded("/administrator")).toBe(false);
    expect(isLifestyleTintExcluded("/account")).toBe(true);
    expect(isLifestyleTintExcluded("/my-photos")).toBe(true);
    expect(isLifestyleTintExcluded("/edit-order")).toBe(true);
    expect(isLifestyleTintExcluded("/orders/1/receipt")).toBe(true);
    expect(isLifestyleTintExcluded("/accounting")).toBe(false);
    expect(isLifestyleTintExcluded("/")).toBe(false);
    expect(isLifestyleTintExcluded("/studio-rental")).toBe(false);
    expect(isLifestyleTintExcluded("/lifestyle-home")).toBe(false);
  });

  test("the boot script follows the last known state, default on", () => {
    expect(runBoot("/", null)).toBe(true); // first visit = the default (on)
    expect(runBoot("/", "1")).toBe(true);
    expect(runBoot("/", "0")).toBe(false); // the owner switched it off and this browser has seen that
    expect(runBoot("/studio-rental", null)).toBe(true);
  });

  test("the boot script never tints the admin and never throws", () => {
    expect(runBoot("/admin/orders", null)).toBe(false);
    expect(runBoot("/admin", "1")).toBe(false);
    expect(runBoot("/", "throws")).toBe(false); // blocked storage: nothing happens, no exception
  });
});
