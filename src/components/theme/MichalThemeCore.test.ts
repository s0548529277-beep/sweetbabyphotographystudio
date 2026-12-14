import { describe, expect, test } from "bun:test";
import { MICHAL_THEME_CLASS, isMichalThemePath, michalThemeBootScript } from "./MichalThemeCore";

/** Runs the inline boot script against a fake page and returns whether it set the class. */
function runBoot(pathname: string): boolean {
  const classes = new Set<string>();
  const g = globalThis as any;
  const saved = { location: g.location, document: g.document };
  g.location = { pathname };
  g.document = { documentElement: { classList: { add: (c: string) => classes.add(c) } } };
  try {
    new Function(michalThemeBootScript())();
  } finally {
    g.location = saved.location;
    g.document = saved.document;
  }
  return classes.has(MICHAL_THEME_CLASS);
}

const WITH_LOOK = [
  "/admin",
  "/admin/orders",
  "/admin/finance",
  "/admin/options",
  "/admin/lifestyle-home",
  "/admin/mail-chat",
  "/account",
  "/my-photos",
  "/edit-order",
  "/orders/123/receipt",
];
const WITHOUT_LOOK = [
  "/",
  "/lifestyle-home",
  "/studio-rental",
  "/administrator",
  "/accounting",
  "/admin/whatsapp",
  "/admin/newborn-packages",
  "/admin/client-management",
  "/admin/outdoor-packages",
  "/admin/outdoor-packages/abc",
  "/admin/photo-clients",
  "/admin/photo-clients/abc",
  "/newborn/gallery/xyz",
];

describe("photographer look of admin + personal area", () => {
  test("the pages that get it", () => {
    for (const p of WITH_LOOK) expect(isMichalThemePath(p)).toBe(true);
  });
  test("whatsapp, client management and the public site keep their own look", () => {
    for (const p of WITHOUT_LOOK) expect(isMichalThemePath(p)).toBe(false);
  });
  test("the boot script decides exactly like the component", () => {
    for (const p of [...WITH_LOOK, ...WITHOUT_LOOK]) expect(runBoot(p)).toBe(isMichalThemePath(p));
  });
});
