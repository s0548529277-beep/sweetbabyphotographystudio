// The ready-made WhatsApp buttons: the pure rules (validation, merge with the defaults, order, sending plan, uploads).
// The studio site's own default buttons are tested in whatsapp-quick-buttons-defaults.test.ts.
import { describe, expect, test } from "bun:test";
import {
  QUICK_LIMITS,
  addButton,
  buildLinkMessage,
  buttonPreview,
  buttonsOfGroup,
  checkQuickUpload,
  checkStepMedia,
  compactForSave,
  describeSend,
  differsFromDefault,
  emptyButton,
  groupsWithButtons,
  interleavePhotoLists,
  isHttpsUrl,
  isImageHttpsUrl,
  makeCustomId,
  mediaInfo,
  mediaPreview,
  mergePhotoLists,
  mergeWithDefaults,
  moveButton,
  normalizeButtons,
  planQuickSend,
  removeButton,
  renumber,
  replaceButton,
  resetToDefault,
  resolveMediaUrl,
  runSendSteps,
  sendFailureText,
  sentSummary,
  uploadExt,
  validateButton,
  validateSavedList,
  type QuickButton,
} from "./whatsapp-quick-buttons";

const HEB = /[א-ת]/;
const photo = (n: number) => `https://example.com/p/${n}.jpg`;

const text = (id: string, over: Partial<QuickButton> = {}): QuickButton => ({ id, label: id, kind: "text", group: "texts", enabled: true, order: 0, text: "שלום", ...over });
const defs: QuickButton[] = [
  { id: "d-a", label: "אחד", kind: "link", group: "links", enabled: true, order: 10, builtin: true, url: "https://a.example.com", text: "הנה:" },
  { id: "d-b", label: "שניים", kind: "link", group: "links", enabled: true, order: 20, builtin: true, url: "https://b.example.com" },
  { id: "d-c", label: "שלוש", kind: "photos", group: "photos", enabled: true, order: 10, builtin: true, topic: "newborn" },
];

describe("limits", () => {
  test("a photos button sends up to ten photos", () => {
    expect(QUICK_LIMITS.topicPhotos).toBe(10);
    expect(QUICK_LIMITS.customPhotos).toBe(10);
    expect(QUICK_LIMITS.videoBytes).toBe(16 * 1024 * 1024);
    expect(QUICK_LIMITS.imageBytes).toBe(5 * 1024 * 1024);
  });
});

describe("addresses", () => {
  test("https only, a real host, no user name, no spaces", () => {
    expect(isHttpsUrl("https://sweetbabyphoto.shop/a")).toBe(true);
    expect(isHttpsUrl("http://sweetbabyphoto.shop")).toBe(false);
    expect(isHttpsUrl("https://user:pw@example.com")).toBe(false);
    expect(isHttpsUrl("https://localhost")).toBe(false);
    expect(isHttpsUrl("https://a.com/ b")).toBe(false);
    expect(isHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpsUrl(42)).toBe(false);
  });
  test("a picture address must end in jpg / png (a query string does not count)", () => {
    expect(isImageHttpsUrl("https://a.example.com/x.jpg?token=1")).toBe(true);
    expect(isImageHttpsUrl("https://a.example.com/x.PNG")).toBe(true);
    expect(isImageHttpsUrl("https://a.example.com/x.webp")).toBe(false);
    expect(isImageHttpsUrl("https://a.example.com/x")).toBe(false);
  });
});

describe("validateButton", () => {
  test("a text button is cleaned and kept", () => {
    const r = validateButton({ id: "t1", label: "  שלום   עולם ", kind: "text", text: " הודעה \r\n שנייה ", extra: "x" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.button.label).toBe("שלום עולם");
      expect(r.button.text).toBe("הודעה \n שנייה");
      expect(r.button.group).toBe("texts");
      expect(r.button.enabled).toBe(true);
      expect((r.button as any).extra).toBeUndefined();
    }
  });
  test("errors come back in Hebrew", () => {
    const cases: unknown[] = [
      null,
      { id: "Bad Id", label: "x", kind: "text", text: "a" },
      { id: "ok", label: "", kind: "text", text: "a" },
      { id: "ok", label: "x".repeat(41), kind: "text", text: "a" },
      { id: "ok", label: "x", kind: "nope" },
      { id: "ok", label: "x", kind: "text", text: "" },
      { id: "ok", label: "x", kind: "link", url: "http://a.com" },
      { id: "ok", label: "x", kind: "image", media: { type: "url", url: "https://a.com/x.gif" } },
      { id: "ok", label: "x", kind: "video", media: { type: "storage", path: "whatsapp-quick/a.png" } },
      { id: "ok", label: "x", kind: "photos" },
      { id: "ok", label: "x", kind: "photos", topic: "unknown-topic" },
    ];
    for (const c of cases) {
      const r = validateButton(c, { topics: ["newborn"] });
      expect(r.ok).toBe(false);
      if (!r.ok) for (const e of r.errors) expect(e).toMatch(HEB);
    }
  });
  test("a video may point at a file on the site by full https address, a site path or an upload", () => {
    for (const media of [
      { type: "url", url: "https://sweetbabyphoto.shop/whatsapp-videos/lifestyle.mp4" },
      { type: "site", path: "/whatsapp-videos/lifestyle.mp4" },
      { type: "storage", path: "whatsapp-quick/abc-123.mp4", name: "סרטון.mp4", size: 1000 },
    ]) {
      const r = validateButton({ id: "v", label: "סרטון", kind: "video", media });
      expect(r.ok).toBe(true);
    }
    expect(validateButton({ id: "v", label: "x", kind: "video", media: { type: "url", url: "https://www.youtube.com/watch?v=1" } }).ok).toBe(false);
  });
  test("a photos button: a category or up to ten own photos, the own list wins and repeats are dropped", () => {
    const own = Array.from({ length: 10 }, (_, i) => ({ type: "url", url: photo(i) }));
    const r = validateButton({ id: "p", label: "תמונות", kind: "photos", topic: "newborn", photos: [...own, own[0]] }, { topics: ["newborn"] });
    expect(r.ok).toBe(false); // eleven
    const ok = validateButton({ id: "p", label: "תמונות", kind: "photos", photos: [...own, ]}, { topics: ["newborn"] });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.button.photos).toHaveLength(10);
    const dup = validateButton({ id: "p", label: "תמונות", kind: "photos", photos: [own[0], own[0], own[1]] });
    expect(dup.ok && dup.button.photos?.length).toBe(2);
  });
  test("never trusts a builtin flag from the data", () => {
    const r = validateButton({ id: "t", label: "x", kind: "text", text: "a", builtin: true });
    expect(r.ok && (r.button as any).builtin).toBeUndefined();
  });
});

describe("order", () => {
  test("renumber sorts by group and order and numbers each group 10, 20, 30", () => {
    const list = [text("b", { order: 5 }), { ...defs[0], order: 99 }, text("a", { order: 1 })];
    const out = renumber(list);
    expect(out.map((b) => b.id)).toEqual(["d-a", "a", "b"]); // links group before the texts group
    expect(out.map((b) => b.order)).toEqual([10, 10, 20]);
  });
  test("moveButton moves one place inside the group and never across groups", () => {
    const list = renumber([text("a"), text("b"), text("c"), defs[0]]);
    expect(moveButton(list, "c", "up").filter((b) => b.group === "texts").map((b) => b.id)).toEqual(["a", "c", "b"]);
    expect(moveButton(list, "a", "up").filter((b) => b.group === "texts").map((b) => b.id)).toEqual(["a", "b", "c"]);
    expect(moveButton(list, "c", "down").filter((b) => b.group === "texts").map((b) => b.id)).toEqual(["a", "b", "c"]);
    expect(moveButton(list, "zzz", "up")).toEqual(list);
  });
  test("a hidden button still counts for the order (so it can be moved and brought back)", () => {
    const list = renumber([text("a"), text("b", { enabled: false }), text("c")]);
    expect(moveButton(list, "c", "up").map((b) => b.id)).toEqual(["a", "c", "b"]);
  });
  test("groups: only those with buttons, hidden ones left out on request", () => {
    const list = renumber([text("a", { enabled: false }), defs[0]]);
    expect(groupsWithButtons(list).map((g) => g.id)).toEqual(["links", "texts"]);
    expect(groupsWithButtons(list, true).map((g) => g.id)).toEqual(["links"]);
    expect(buttonsOfGroup(list, "texts", true)).toHaveLength(0);
  });
  test("normalizeButtons drops invalid and repeated buttons", () => {
    const out = normalizeButtons([text("a"), text("a"), { id: "bad", kind: "text" }, "x", null, text("b")]);
    expect(out.map((b) => b.id)).toEqual(["a", "b"]);
    expect(normalizeButtons("nope")).toEqual([]);
  });
});

describe("mergeWithDefaults", () => {
  test("nothing saved = the defaults, all marked builtin", () => {
    const out = mergeWithDefaults(undefined, defs);
    expect(out).toHaveLength(3);
    expect(out.every((b) => b.builtin)).toBe(true);
  });
  test("a stub changes only name, switch and place and keeps the CURRENT default content", () => {
    const stub = [{ id: "d-a", enabled: false, label: "השם שלי", order: 30 }];
    const changedDefaults = [{ ...defs[0], url: "https://new.example.com" }, defs[1], defs[2]];
    const out = mergeWithDefaults(stub, changedDefaults);
    const a = out.find((b) => b.id === "d-a")!;
    expect(a.enabled).toBe(false);
    expect(a.label).toBe("השם שלי");
    expect(a.url).toBe("https://new.example.com");
  });
  test("a button she switched off stays in the list so it can be brought back", () => {
    const out = mergeWithDefaults([{ id: "d-b", enabled: false }], defs);
    expect(out.find((b) => b.id === "d-b")?.enabled).toBe(false);
  });
  test("a custom button is kept; an invalid custom button is dropped; a repeat is ignored", () => {
    const out = mergeWithDefaults([text("mine"), { id: "broken", kind: "link", label: "x", url: "http://no" }, text("mine", { label: "second" })], defs);
    expect(out.map((b) => b.id)).toContain("mine");
    expect(out.find((b) => b.id === "mine")?.builtin).toBe(false);
    expect(out.some((b) => b.id === "broken")).toBe(false);
    expect(out.find((b) => b.id === "mine")?.label).toBe("mine");
  });
  test("a saved built-in with a broken content falls back to the default", () => {
    const out = mergeWithDefaults([{ id: "d-a", kind: "link", label: "x", url: "javascript:alert(1)", enabled: false }], defs);
    const a = out.find((b) => b.id === "d-a")!;
    expect(a.url).toBe("https://a.example.com");
    expect(a.enabled).toBe(false);
  });
  test("a new default appears by itself next to what was saved", () => {
    const out = mergeWithDefaults([{ id: "d-a", enabled: true }], defs);
    expect(out.map((b) => b.id).sort()).toEqual(["d-a", "d-b", "d-c"]);
  });
  test("compactForSave stores unchanged built-ins as small stubs and the rest in full, then merges back the same", () => {
    const merged = mergeWithDefaults([{ id: "d-a", label: "אחר" }, text("mine")], defs);
    const compact = compactForSave(merged, defs);
    const stub = compact.find((c) => c.id === "d-a")!;
    expect(Object.keys(stub).sort()).toEqual(["enabled", "id", "label", "order"]);
    const mine = compact.find((c) => c.id === "mine")!;
    expect(mine.kind).toBe("text");
    expect("builtin" in mine).toBe(false);
    expect(mergeWithDefaults(compact, defs)).toEqual(merged);
  });
  test("a built-in whose content she changed is stored in full", () => {
    const merged = mergeWithDefaults([], defs).map((b) => (b.id === "d-c" ? { ...b, topic: "halaka" } : b));
    const compact = compactForSave(merged, defs);
    expect(compact.find((c) => c.id === "d-c")?.topic).toBe("halaka");
  });
  test("resetToDefault brings back one built-in in its current place; differsFromDefault tells when to offer it", () => {
    const merged = mergeWithDefaults([{ id: "d-a", label: "אחר", enabled: false }], defs);
    expect(differsFromDefault(merged.find((b) => b.id === "d-a")!, defs)).toBe(true);
    expect(differsFromDefault(merged.find((b) => b.id === "d-b")!, defs)).toBe(false);
    const reset = resetToDefault(merged, "d-a", defs);
    expect(reset.find((b) => b.id === "d-a")?.label).toBe("אחד");
    expect(reset.find((b) => b.id === "d-a")?.enabled).toBe(true);
    expect(resetToDefault(merged, "nope", defs)).toEqual(merged);
  });
});

describe("editing the list", () => {
  test("a new button goes to the end of its group, a repeated id gets a fresh one", () => {
    const list = mergeWithDefaults([], defs);
    const added = addButton(list, text("n1", { group: "links", kind: "link", url: "https://c.example.com" } as any));
    const links = added.filter((b) => b.group === "links").map((b) => b.id);
    expect(links[links.length - 1]).toBe("n1");
    const again = addButton(added, text("n1"));
    expect(new Set(again.map((b) => b.id)).size).toBe(again.length);
  });
  test("only a button she added herself can be deleted", () => {
    const list = addButton(mergeWithDefaults([], defs), text("mine"));
    expect(removeButton(list, "mine").some((b) => b.id === "mine")).toBe(false);
    expect(removeButton(list, "d-a").some((b) => b.id === "d-a")).toBe(true);
    expect(removeButton(list, "zzz")).toHaveLength(list.length);
  });
  test("replaceButton keeps the builtin flag and puts a button moved to another group at its end", () => {
    const list = mergeWithDefaults([], defs);
    const out = replaceButton(list, { ...list.find((b) => b.id === "d-a")!, group: "texts", kind: "text", text: "מילים" });
    const a = out.find((b) => b.id === "d-a")!;
    expect(a.builtin).toBe(true);
    expect(a.group).toBe("texts");
    expect(replaceButton(list, text("unknown"))).toEqual(list);
  });
  test("emptyButton and makeCustomId give free ids", () => {
    const rand = (() => {
      const seq = ["aaa", "aaa", "bbb"];
      return () => seq.shift() ?? "zzz";
    })();
    expect(makeCustomId(["custom-aaa"], rand)).toBe("custom-bbb");
    const b = emptyButton("photos", [], () => "q1");
    expect(b.id).toBe("custom-q1");
    expect(b.group).toBe("photos");
    expect(b.photos).toEqual([]);
    expect(b.builtin).toBe(false);
    expect(validateButton(b).ok).toBe(false); // not valid until she fills it in
  });
  test("validateSavedList: a stub passes, an invalid button is named in Hebrew, a repeated id fails", () => {
    expect(validateSavedList([{ id: "d-a", enabled: false }, text("mine")], defs).ok).toBe(true);
    const bad = validateSavedList([text("mine", { text: "" }), { id: "d-a", kind: "link", label: "האתר", url: "http://x.com" }], defs);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.some((e) => e.startsWith("mine:"))).toBe(true);
      expect(bad.errors.some((e) => e.startsWith("האתר:"))).toBe(true);
      for (const e of bad.errors) expect(e).toMatch(HEB);
    }
    expect(validateSavedList([text("x"), text("x")], defs).ok).toBe(false);
    expect(validateSavedList("nope", defs).ok).toBe(false);
    expect(validateSavedList(Array.from({ length: QUICK_LIMITS.buttons + 1 }, (_, i) => text(`t${i}`)), defs).ok).toBe(false);
  });
});

describe("the sending plan", () => {
  test("an image / a video is one step with its caption", () => {
    const img = planQuickSend({ ...text("i"), kind: "image", media: { type: "site", path: "/a.png" }, caption: "כיתוב" });
    expect("steps" in img && img.steps).toEqual([{ type: "image", media: { type: "site", path: "/a.png" }, caption: "כיתוב" }]);
    const vid = planQuickSend({ ...text("v"), kind: "video", media: { type: "url", url: "https://a.example.com/v.mp4" } });
    expect("steps" in vid && vid.steps[0].type).toBe("video");
    expect("error" in planQuickSend({ ...text("i"), kind: "image" })).toBe(true);
  });
  test("a category sends up to ten photos, one image message each, the caption only on the first", () => {
    const urls = Array.from({ length: 14 }, (_, i) => photo(i));
    const plan = planQuickSend({ ...text("p"), kind: "photos", topic: "newborn", caption: "תמונות" }, urls);
    expect("steps" in plan).toBe(true);
    if ("steps" in plan) {
      expect(plan.steps).toHaveLength(10);
      expect(plan.steps.every((s) => s.type === "image")).toBe(true);
      expect(plan.steps[0].caption).toBe("תמונות");
      expect(plan.steps[1].caption).toBeUndefined();
    }
  });
  test("fewer than ten in the category sends what there is, repeats and non-pictures are left out", () => {
    const plan = planQuickSend({ ...text("p"), kind: "photos", topic: "smash" }, [photo(1), photo(1), "https://a.example.com/x.webp", "http://a.example.com/y.jpg", photo(2)]);
    expect("steps" in plan && plan.steps).toHaveLength(2);
  });
  test("her own list beats the category", () => {
    const plan = planQuickSend({ ...text("p"), kind: "photos", topic: "newborn", photos: [{ type: "url", url: photo(7) }] }, [photo(1), photo(2)]);
    expect("steps" in plan && plan.steps).toHaveLength(1);
  });
  test("an empty category is an error in Hebrew, never a silent send", () => {
    const plan = planQuickSend({ ...text("p"), kind: "photos", topic: "inspiration" }, []);
    expect("error" in plan && plan.error).toMatch(HEB);
  });
  test("a link is her sentence, then the address on its own line, never twice", () => {
    expect(buildLinkMessage({ url: "https://a.example.com", text: "הנה:" })).toBe("הנה:\nhttps://a.example.com");
    expect(buildLinkMessage({ url: "https://a.example.com" })).toBe("https://a.example.com");
    expect(buildLinkMessage({ url: "https://a.example.com", text: "ראי https://a.example.com" })).toBe("ראי https://a.example.com");
  });
  test("mergePhotoLists: first list first, one of each, https jpg / png, at most the limit", () => {
    expect(mergePhotoLists([[photo(1), photo(2)], [photo(2), photo(3)], ["/rel.jpg"]], 3)).toEqual([photo(1), photo(2), photo(3)]);
    expect(mergePhotoLists([[photo(1), photo(2), photo(3)]], 2)).toHaveLength(2);
    expect(mergePhotoLists([])).toEqual([]);
  });
  test("interleavePhotoLists: the first photo of every list, then the second of every list, one of each, at most the limit", () => {
    const a = [photo(1), photo(2), photo(3)];
    const b = [photo(11), photo(12)];
    const c = [photo(21)];
    expect(interleavePhotoLists([a, b, c], 10)).toEqual([photo(1), photo(11), photo(21), photo(2), photo(12), photo(3)]);
    expect(interleavePhotoLists([a, b, c], 4)).toEqual([photo(1), photo(11), photo(21), photo(2)]);
    // an empty list is skipped, a photo that is in two lists is taken once (from the first list), non-pictures are left out
    expect(interleavePhotoLists([[], [photo(1), photo(2)], [photo(1), "https://a.example.com/x.webp", "/rel.jpg", photo(3)]], 10)).toEqual([photo(1), photo(2), photo(3)]);
    expect(interleavePhotoLists([])).toEqual([]);
    expect(interleavePhotoLists([[], []])).toEqual([]);
    // the default limit is the ten of a send
    const many = Array.from({ length: 6 }, (_, i) => Array.from({ length: 5 }, (_, j) => photo(100 * i + j)));
    expect(interleavePhotoLists(many)).toHaveLength(QUICK_LIMITS.topicPhotos);
    expect(interleavePhotoLists(many).slice(0, 6)).toEqual(many.map((l) => l[0]));
  });
  test("resolveMediaUrl: https as is, a site path made absolute, a storage path signed", async () => {
    const sign = async (p: string) => `https://signed.example.com/${p}?t=1`;
    expect(await resolveMediaUrl({ type: "url", url: "https://a.example.com/x.jpg" }, "https://s.example.com/", sign)).toBe("https://a.example.com/x.jpg");
    expect(await resolveMediaUrl({ type: "site", path: "/x/y.png" }, "https://s.example.com/", sign)).toBe("https://s.example.com/x/y.png");
    expect(await resolveMediaUrl({ type: "storage", path: "whatsapp-quick/a.mp4" }, "https://s.example.com", sign)).toBe("https://signed.example.com/whatsapp-quick/a.mp4?t=1");
  });
  test("file name and type from an address or a storage path", () => {
    expect(mediaInfo("https://a.example.com/media/sign/items/pages/abc.jpg?token=1")).toEqual({ filename: "abc.jpg", mime: "image/jpeg" });
    expect(mediaInfo("whatsapp-quick/x.mp4", "הסרטון שלי.mp4")).toEqual({ filename: "הסרטון שלי.mp4", mime: "video/mp4" });
    expect(mediaInfo("/whatsapp-price-lists/newborn.png").mime).toBe("image/png");
  });
  test("a known size over the WhatsApp limit is refused before the send", () => {
    expect(checkStepMedia("video", { type: "storage", path: "whatsapp-quick/a.mp4", size: 17 * 1024 * 1024 })).toMatch(HEB);
    expect(checkStepMedia("video", { type: "storage", path: "whatsapp-quick/a.mp4", size: 15 * 1024 * 1024 })).toBeNull();
    expect(checkStepMedia("image", { type: "storage", path: "whatsapp-quick/a.png", size: 6 * 1024 * 1024 })).toMatch(HEB);
    expect(checkStepMedia("video", { type: "url", url: "https://a.example.com/v.mp4" })).toBeNull();
  });
  test("the toast words", () => {
    expect(sentSummary(Array.from({ length: 10 }, () => ({ type: "image" as const })))).toBe("10 תמונות");
    expect(sentSummary([{ type: "image" }])).toBe("תמונה אחת");
    expect(sentSummary([{ type: "video" }])).toBe("סרטון");
    expect(sentSummary([{ type: "text" }])).toBe("ההודעה");
  });
  test("sendFailureText says how many went out", () => {
    expect(sendFailureText(3, 10, "החיבור נותק")).toBe("נשלחו 3 מתוך 10 הודעות, ואז נעצר: החיבור נותק");
    expect(sendFailureText(0, 10, "החיבור נותק")).toBe("החיבור נותק");
    expect(sendFailureText(0, 1, "")).toBe("השליחה נכשלה");
  });
});

describe("runSendSteps", () => {
  test("sends in order with a pause between two messages (none before the first)", async () => {
    const log: string[] = [];
    const pauses: number[] = [];
    const run = await runSendSteps([1, 2, 3], async (n) => void log.push(`send${n}`), { gapMs: 600, sleep: async (ms) => void pauses.push(ms) });
    expect(run).toEqual({ sent: 3, total: 3, error: null });
    expect(log).toEqual(["send1", "send2", "send3"]);
    expect(pauses).toEqual([600, 600]);
  });
  test("stops at the first failure and says how many went out", async () => {
    const log: number[] = [];
    const run = await runSendSteps(
      Array.from({ length: 10 }, (_, i) => i),
      async (n) => {
        if (n === 4) throw new Error("וואטסאפ סירבה לתמונה");
        log.push(n);
      },
      { gapMs: 0 },
    );
    expect(log).toEqual([0, 1, 2, 3]);
    expect(run.sent).toBe(4);
    expect(run.error).toBe("נשלחו 4 מתוך 10 הודעות, ואז נעצר: וואטסאפ סירבה לתמונה");
  });
  test("the first message failing gives just the reason; progress is reported; errorText maps the error", async () => {
    const seen: number[] = [];
    const run = await runSendSteps(["a", "b"], async (s) => { if (s === "a") throw new Error("x"); }, { gapMs: 0, errorText: () => "סיבה בעברית", onProgress: (n) => void seen.push(n) });
    expect(run).toEqual({ sent: 0, total: 2, error: "סיבה בעברית" });
    const ok = await runSendSteps(["a", "b"], async () => {}, { gapMs: 0, onProgress: (n) => void seen.push(n) });
    expect(ok.error).toBeNull();
    expect(seen).toEqual([1, 2]);
  });
});

describe("uploads", () => {
  test("pictures: jpg / png up to 5MB", () => {
    expect(checkQuickUpload({ kind: "image", mime: "image/png", size: 1000 })).toBeNull();
    expect(checkQuickUpload({ kind: "image", mime: "image/webp", size: 1000 })).toMatch(HEB);
    expect(checkQuickUpload({ kind: "image", mime: "image/jpeg", size: 6 * 1024 * 1024 })).toMatch(HEB);
    expect(checkQuickUpload({ kind: "image", mime: "image/jpeg", size: 0 })).toMatch(HEB);
  });
  test("videos: mp4 up to 16MB, with the reason in Hebrew before anything is uploaded", () => {
    expect(checkQuickUpload({ kind: "video", mime: "video/mp4", size: 15 * 1024 * 1024 })).toBeNull();
    expect(checkQuickUpload({ kind: "video", mime: "video/mp4", size: 17 * 1024 * 1024 })).toContain("16MB");
    expect(checkQuickUpload({ kind: "video", mime: "video/quicktime", size: 1000 })).toMatch(HEB);
    expect(checkQuickUpload({ kind: "video", mime: "", size: 1000, fileName: "a.mp4" })).toBeNull();
  });
  test("the stored extension", () => {
    expect(uploadExt("image", "image/png")).toBe("png");
    expect(uploadExt("image", "image/jpeg")).toBe("jpg");
    expect(uploadExt("video", "video/mp4")).toBe("mp4");
    expect(uploadExt("video", "video/3gpp")).toBe("3gp");
  });
});

describe("thumbnails and descriptions", () => {
  const src = { storagePreviews: { "whatsapp-quick/a.png": "/media/sign/items/whatsapp-quick/a.png?token=1" }, topicFirst: { newborn: "https://a.example.com/n.jpg", smash: null } };
  test("an image shows its picture, a category its first photo, a video none", () => {
    expect(buttonPreview({ ...text("i"), kind: "image", media: { type: "site", path: "/p.png" } }, src)).toBe("/p.png");
    expect(buttonPreview({ ...text("i"), kind: "image", media: { type: "storage", path: "whatsapp-quick/a.png" } }, src)).toContain("/media/sign/");
    expect(buttonPreview({ ...text("p"), kind: "photos", topic: "newborn" }, src)).toBe("https://a.example.com/n.jpg");
    expect(buttonPreview({ ...text("p"), kind: "photos", topic: "smash" }, src)).toBeNull();
    expect(buttonPreview({ ...text("p"), kind: "photos", topic: "newborn", photos: [{ type: "url", url: photo(3) }] }, src)).toBe(photo(3));
    expect(buttonPreview({ ...text("v"), kind: "video", media: { type: "url", url: "https://a.example.com/v.mp4" } }, src)).toBeNull();
    expect(mediaPreview(undefined, {})).toBeNull();
  });
  test("describeSend says ten photos for a category", () => {
    expect(describeSend({ ...text("p"), kind: "photos", topic: "newborn" }, () => "ניו בורן")).toBe("עד 10 תמונות: ניו בורן");
    expect(describeSend({ ...text("p"), kind: "photos", photos: [{ type: "url", url: photo(1) }, { type: "url", url: photo(2) }] })).toBe("2 תמונות שבחרת");
  });
});
