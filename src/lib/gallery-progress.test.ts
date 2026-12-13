import { describe, expect, test } from "bun:test";
import { galleryProgress, galleryStage, selectionText } from "./gallery-progress";

const c = (proofs: number, selected = 0, edited = 0) => ({ proofs, selected, edited });

describe("galleryStage", () => {
  test("no photos = empty", () => expect(galleryStage({ counts: c(0) })).toBe("empty"));
  test("photos, not sent = ready", () => expect(galleryStage({ counts: c(30) })).toBe("ready"));
  test("sent, not opened = sent", () => expect(galleryStage({ sentAt: "2026-12-01", counts: c(30) })).toBe("sent"));
  test("opened from the hub counts as sent", () => expect(galleryStage({ openedAt: "2026-12-01", counts: c(30) })).toBe("sent"));
  test("viewed = choosing", () => expect(galleryStage({ sentAt: "x", viewedAt: "y", counts: c(30) })).toBe("choosing"));
  test("a temporary pick = choosing even without a view stamp", () => expect(galleryStage({ sentAt: "x", counts: c(30, 3) })).toBe("choosing"));
  test("final selection = chosen", () => expect(galleryStage({ sentAt: "x", viewedAt: "y", chosenAt: "z", counts: c(30, 12) })).toBe("chosen"));
  test("edited photos or delivered stamp = delivered", () => {
    expect(galleryStage({ chosenAt: "z", counts: c(30, 12, 12) })).toBe("delivered");
    expect(galleryStage({ chosenAt: "z", deliveredAt: "d", counts: c(30, 12) })).toBe("delivered");
  });
});

describe("selection text and chips", () => {
  test("with a limit", () => expect(selectionText(20, c(40, 12))).toBe("נבחרו 12 מתוך 20"));
  test("without a limit", () => expect(selectionText(null, c(40, 12))).toBe("נבחרו 12 (ללא הגבלה)"));
  test("no proof photos = no text", () => expect(selectionText(20, c(0))).toBeNull());
  test("over the limit is flagged", () => {
    const p = galleryProgress({ sentAt: "x", maxSelections: 10, counts: c(40, 12) });
    expect(p.chips.some((x) => x.text.includes("יותר מהמגבלה") && x.tone === "warn")).toBe(true);
  });
  test("temporary pick says it was not sent yet", () => {
    const p = galleryProgress({ sentAt: "x", viewedAt: "y", maxSelections: 20, counts: c(40, 1) });
    expect(p.chips.some((x) => x.text.includes("עוד לא נשלחה"))).toBe(true);
    expect(p.selectionText).toBe("נבחרו 1 מתוך 20");
  });
  test("default step follows the stage", () => {
    expect(galleryProgress({ counts: c(0) }).defaultStep).toBe("upload");
    expect(galleryProgress({ counts: c(5) }).defaultStep).toBe("send");
    expect(galleryProgress({ sentAt: "x", counts: c(5) }).defaultStep).toBe("select");
    expect(galleryProgress({ chosenAt: "x", counts: c(5, 2, 2) }).defaultStep).toBe("deliver");
  });
});
