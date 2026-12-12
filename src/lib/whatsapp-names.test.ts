import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanName,
  displayNameFor,
  formatPhoneLocal,
  indexNames,
  indexNamesWithSource,
  namesFromMessages,
  parseManualNames,
  phoneKey,
  resolveNameWithSource,
  searchHaystack,
  SOURCE_MANUAL,
  SOURCE_WHATSAPP,
  withManualName,
} from "./whatsapp-names";

test("phoneKey matches any format by the last 9 digits and ignores non-numbers", () => {
  assert.equal(phoneKey("972523975659"), "523975659");
  assert.equal(phoneKey("+972 52-397-5659"), "523975659");
  assert.equal(phoneKey("0523975659"), "523975659");
  assert.equal(phoneKey("unknown"), "");
  assert.equal(phoneKey(null), "");
  assert.equal(phoneKey("123"), "");
});

test("formatPhoneLocal shows Israeli numbers locally and leaves foreign ones alone", () => {
  assert.equal(formatPhoneLocal("972523975659"), "052-397-5659");
  assert.equal(formatPhoneLocal("0523975659"), "052-397-5659");
  assert.equal(formatPhoneLocal("16465894168"), "16465894168");
  assert.equal(formatPhoneLocal(null), "");
});

test("cleanName drops generic placeholders, numbers and e-mails", () => {
  assert.equal(cleanName("  אורית   עשור "), "אורית עשור");
  assert.equal(cleanName("WhatsApp Business"), "");
  assert.equal(cleanName("whatsapp business"), "");
  assert.equal(cleanName("לקוחה"), "");
  assert.equal(cleanName("052-397-5659"), "");
  assert.equal(cleanName("+972523975659"), "");
  assert.equal(cleanName("a@b.co"), "");
  assert.equal(cleanName(null), "");
  assert.equal(cleanName("Dana Levi"), "Dana Levi");
});

test("namesFromMessages takes a real name from any message of the number, newest real name wins", () => {
  const rows = [
    { phone: "972523975659", contact_name: "WhatsApp Business" },
    { phone: "972523975659", contact_name: null },
    { phone: "972523975659", contact_name: "אורית עשור" },
    { phone: "972523975659", contact_name: "אורית ישנה" },
    { phone: "972528071770", contact_name: null },
  ];
  const m = namesFromMessages(rows);
  assert.equal(m.get("523975659"), "אורית עשור");
  assert.equal(m.has("528071770"), false);
});

test("indexNames: first table in priority order wins, formats do not matter, wanted keys only", () => {
  const orders = [{ phone: "052-807-1770", name: "דנה כהן" }];
  const leads = [
    { phone: "0528071770", name: "דנה (ליד)" },
    { phone: "+972 55 317 3954", name: "נועה לוי" },
    { phone: "0501111111", name: "לא מבוקש" },
  ];
  const wanted = new Set(["528071770", "553173954"]);
  const m = indexNames([orders, leads], wanted);
  assert.equal(m.get("528071770"), "דנה כהן");
  assert.equal(m.get("553173954"), "נועה לוי");
  assert.equal(m.has("501111111"), false);
});

test("displayNameFor: message name first, then saved records, else empty", () => {
  const fromMsgs = new Map([["523975659", "אורית עשור"]]);
  const fromRecs = new Map([
    ["523975659", "אורית (רשומה)"],
    ["528071770", "דנה כהן"],
  ]);
  assert.equal(displayNameFor("972523975659", fromMsgs, fromRecs), "אורית עשור");
  assert.equal(displayNameFor("972528071770", fromMsgs, fromRecs), "דנה כהן");
  assert.equal(displayNameFor("972500000000", fromMsgs, fromRecs), "");
  assert.equal(displayNameFor("unknown", fromMsgs, fromRecs), "");
});

test("searchHaystack finds a conversation by name, stored number, local format or the 0-prefixed number", () => {
  const h = searchHaystack("אורית עשור", "972523975659");
  assert.ok(h.includes("אורית"));
  assert.ok(h.includes("972523975659"));
  assert.ok(h.includes("052-397-5659"));
  assert.ok(h.includes("0523975659"));
});

// ---- manual names + source labels ----

test("indexNamesWithSource keeps the label of the table the name came from, priority order wins", () => {
  const m = indexNamesWithSource([
    { label: "הזמנת ניו-בורן", records: [{ phone: "0523975659", name: "אורית" }] },
    { label: "ליד", records: [{ phone: "052-397-5659", name: "אורית ב" }, { phone: "0501234567", name: "דנה" }] },
  ]);
  assert.deepEqual(m.get("523975659"), { name: "אורית", source: "הזמנת ניו-בורן" });
  assert.deepEqual(m.get("501234567"), { name: "דנה", source: "ליד" });
});

test("resolveNameWithSource: manual beats WhatsApp name beats saved record; null when unknown", () => {
  const rec = new Map([["523975659", { name: "מרשומה", source: "ליד" }]]);
  const msg = new Map([["523975659", "מוואטסאפ"]]);
  const man = new Map([["523975659", "ידני"]]);
  assert.deepEqual(resolveNameWithSource("972523975659", man, msg, rec), { name: "ידני", source: SOURCE_MANUAL });
  assert.deepEqual(resolveNameWithSource("972523975659", new Map(), msg, rec), { name: "מוואטסאפ", source: SOURCE_WHATSAPP });
  assert.deepEqual(resolveNameWithSource("972523975659", new Map(), new Map(), rec), { name: "מרשומה", source: "ליד" });
  assert.equal(resolveNameWithSource("972500000000", new Map(), new Map(), rec), null);
  assert.equal(resolveNameWithSource("unknown", man, msg, rec), null);
});

test("withManualName sets, replaces and removes a manual name; parseManualNames reads it back", () => {
  let raw = withManualName(null, "972523975659", "  אורית   עשור ", "2026-12-12T10:00:00Z");
  assert.equal(parseManualNames(raw).get("523975659"), "אורית עשור");
  raw = withManualName(raw, "0523975659", "אורית ב", "2026-12-12T11:00:00Z");
  assert.equal(parseManualNames(raw).get("523975659"), "אורית ב");
  raw = withManualName(raw, "0501234567", "דנה", "2026-12-12T12:00:00Z");
  assert.equal(parseManualNames(raw).size, 2);
  raw = withManualName(raw, "972523975659", "", "2026-12-12T13:00:00Z");
  assert.equal(parseManualNames(raw).has("523975659"), false);
  assert.equal(parseManualNames(raw).size, 1);
  assert.throws(() => withManualName(raw, "unknown", "x", "2026-12-12T13:00:00Z"));
  // a generic name is not stored as a name
  assert.equal(parseManualNames(withManualName(null, "0523975659", "לקוחה", "2026-12-12T13:00:00Z")).size, 0);
  // garbage JSON does not crash
  assert.equal(parseManualNames("{not json").size, 0);
});
