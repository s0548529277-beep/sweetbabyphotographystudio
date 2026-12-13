import test from "node:test";
import assert from "node:assert/strict";
import { buildChatUi } from "./ai.functions";
import { whatsappContinueUrl } from "./whatsapp-continue";

// The "continue on WhatsApp" button of the site chat: it appears only when send_message_to_studio returned a link (the tool returns it
// only for a phone that is not on a kosher line), and only for a link to the studio's own WhatsApp line.
const step = (output: unknown) => [{ toolCalls: [], toolResults: [{ toolName: "send_message_to_studio", output }] }];

test("a link returned by send_message_to_studio becomes the WhatsApp button", async () => {
  const href = whatsappContinueUrl("שלום");
  const ui = await buildChatUi(step({ ok: true, whatsappHref: href }));
  assert.deepEqual(ui.whatsapp, { href });
});

test("no link from the tool = no button (kosher line, landline, no phone)", async () => {
  assert.equal((await buildChatUi(step({ ok: true }))).whatsapp, undefined);
});

test("a failed send, or a link to some other address, never becomes a button", async () => {
  assert.equal((await buildChatUi(step({ ok: false, whatsappHref: whatsappContinueUrl("x") }))).whatsapp, undefined);
  assert.equal((await buildChatUi(step({ ok: true, whatsappHref: "https://wa.me/972500000000?text=x" }))).whatsapp, undefined);
  assert.equal((await buildChatUi(step({ ok: true, whatsappHref: "https://evil.example/wa.me/972534181051" }))).whatsapp, undefined);
});
