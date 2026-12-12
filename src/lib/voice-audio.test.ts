import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VOICE_AUDIO_KEYS,
  VOICE_AUDIO_TEXTS,
  buildAudioPlan,
  isVoiceAudioActive,
  localPhone,
  parseVoiceAudioVoice,
  splitTextByAudio,
  voiceAudioFileName,
  withRecordedTexts,
} from "./voice-audio";

test("file names: woman sbp_<key>, man sbp_m_<key>", () => {
  assert.equal(voiceAudioFileName("greeting"), "sbp_greeting");
  assert.equal(voiceAudioFileName("greeting", "male"), "sbp_m_greeting");
  assert.equal(voiceAudioFileName("greeting", "alma"), "sbp_a_greeting");
});

test("owner mode only for the owner's numbers (any format)", () => {
  assert.equal(localPhone("+972 54-852-9277"), "0548529277");
  assert.equal(isVoiceAudioActive("owner", "972548529277"), true);
  assert.equal(isVoiceAudioActive("owner", "0521234567"), false);
  assert.equal(isVoiceAudioActive("off", "0548529277"), false);
  assert.equal(isVoiceAudioActive("on", "0521234567"), true);
});

test("greeting + menu becomes two files; dynamic text stays text", () => {
  const plan = buildAudioPlan("", "");
  const both = splitTextByAudio(`${VOICE_AUDIO_TEXTS.greeting} ${VOICE_AUDIO_TEXTS.menu_prompt_dtmf}`, plan.items);
  assert.deepEqual(both, [
    { kind: "file", file: "sbp_greeting" },
    { kind: "file", file: "sbp_menu_prompt_dtmf" },
  ]);
  const mixed = splitTextByAudio(`שלום דנה! ${VOICE_AUDIO_TEXTS.menu_prompt_dtmf}`, plan.items);
  assert.deepEqual(mixed, [
    { kind: "text", text: "שלום דנה! " },
    { kind: "file", file: "sbp_menu_prompt_dtmf" },
  ]);
});

test("the thank-you phrase is not split into 'anything else'", () => {
  const plan = buildAudioPlan("", "", "male");
  const parts = splitTextByAudio(VOICE_AUDIO_TEXTS.leave_message_thanks, plan.items);
  assert.deepEqual(parts, [{ kind: "file", file: "sbp_m_leave_message_thanks" }]);
});

test("third voice Alma: stored value parsing and the sbp_a_ plan", () => {
  assert.equal(parseVoiceAudioVoice("alma"), "alma");
  assert.equal(parseVoiceAudioVoice("male"), "male");
  assert.equal(parseVoiceAudioVoice("female"), "female");
  assert.equal(parseVoiceAudioVoice(undefined), "female");
  assert.equal(parseVoiceAudioVoice("anything else"), "female");
  const plan = buildAudioPlan("/", "", "alma");
  const parts = splitTextByAudio(VOICE_AUDIO_TEXTS.leave_message_thanks, plan.items);
  assert.deepEqual(parts, [{ kind: "file", file: "sbp_a_leave_message_thanks" }]);
});

test("fourth voice Maya: stored value parsing and the sbp_my_ plan", () => {
  assert.equal(parseVoiceAudioVoice("maya"), "maya");
  assert.equal(voiceAudioFileName("greeting", "maya"), "sbp_my_greeting");
  const plan = buildAudioPlan("/", "", "maya");
  const parts = splitTextByAudio(VOICE_AUDIO_TEXTS.leave_message_thanks, plan.items);
  assert.deepEqual(parts, [{ kind: "file", file: "sbp_my_leave_message_thanks" }]);
});

test("unknown text stays plain; recorded texts replace phrases", () => {
  const plan = buildAudioPlan("", "");
  assert.deepEqual(splitTextByAudio("טקסט אחר לגמרי", plan.items), [{ kind: "text", text: "טקסט אחר לגמרי" }]);
  const out = withRecordedTexts({ greeting: "x", other: "y" });
  assert.equal(out.greeting, VOICE_AUDIO_TEXTS.greeting);
  assert.equal(out.other, "y");
});

test("every recorded key has a text and unique file", () => {
  const files = new Set(VOICE_AUDIO_KEYS.map((k) => voiceAudioFileName(k)));
  assert.equal(files.size, VOICE_AUDIO_KEYS.length);
  for (const k of VOICE_AUDIO_KEYS) assert.ok(VOICE_AUDIO_TEXTS[k].length > 3);
  assert.equal(VOICE_AUDIO_KEYS.length, 25);
});

test("every recorded phrase has both voices' files in public/voice-prompts", async () => {
  const { existsSync } = await import("node:fs");
  for (const key of VOICE_AUDIO_KEYS) {
    for (const voice of ["female", "male", "alma", "maya"] as const) {
      assert.ok(existsSync(`public/voice-prompts/${voiceAudioFileName(key, voice)}.wav`), `${voice} ${key}`);
    }
  }
});

test("music only under the opening: the three greetings (owner 2026-12-13)", async () => {
  const { VOICE_AUDIO_MUSIC_KEYS } = await import("./voice-audio");
  assert.deepEqual([...VOICE_AUDIO_MUSIC_KEYS].sort(), ["greeting", "greeting_night_early", "greeting_night_late"]);
  for (const k of VOICE_AUDIO_MUSIC_KEYS) assert.ok(VOICE_AUDIO_KEYS.includes(k));
});

test("night greetings: before midnight says tomorrow from eight, after midnight does not", async () => {
  const { nightGreetingKey } = await import("./voice-after-hours.server");
  // Israel is UTC+2 in November: 20:30 UTC = 22:30 Israel, 22:30 UTC = 00:30 Israel, 10:00 UTC = 12:00 Israel.
  assert.equal(nightGreetingKey(new Date("2026-11-29T20:30:00Z")), "greeting_night_late");
  assert.equal(nightGreetingKey(new Date("2026-11-29T22:30:00Z")), "greeting_night_early");
  assert.equal(nightGreetingKey(new Date("2026-11-29T10:00:00Z")), null);
  assert.ok(VOICE_AUDIO_TEXTS.greeting_night_late.includes("מחר משמונה"));
  assert.ok(!VOICE_AUDIO_TEXTS.greeting_night_early.includes("מחר"));
});

test("the new phrases are not contained in any other recorded text (and contain none), so the split is unambiguous", () => {
  const added = ["greeting_night_late", "greeting_night_early", "no_choice", "silence_goodbye"];
  for (const a of added) for (const b of VOICE_AUDIO_KEYS) {
    if (a === b) continue;
    assert.ok(!VOICE_AUDIO_TEXTS[b].includes(VOICE_AUDIO_TEXTS[a]), `${a} inside ${b}`);
    assert.ok(!VOICE_AUDIO_TEXTS[a].includes(VOICE_AUDIO_TEXTS[b]), `${b} inside ${a}`);
  }
});

test("every opening says: press 1 to leave a message that reaches Michal by e-mail, orders on the site only, search Google (owner 2026-12-13)", () => {
  for (const k of ["greeting", "greeting_night_late", "greeting_night_early"]) {
    const t = VOICE_AUDIO_TEXTS[k];
    assert.ok(t.includes("מקישים אחת"), `${k}: press 1`);
    assert.ok(t.includes("מגיעה ישר למייל של הצלמת מיכל סיבוני"), `${k}: the message reaches Michal by e-mail`);
    assert.ok(t.includes("הזמנות סטודיו ואביזרים באתר בלבד"), `${k}: orders on the site only`);
    assert.ok(t.includes("לחפש בגוגל סטודיו סוויט בייבי"), `${k}: search Google`);
  }
});
