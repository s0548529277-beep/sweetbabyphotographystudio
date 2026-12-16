import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VOICE_AUDIO_KEYS,
  VOICE_AUDIO_MAYA_ONLY_KEYS,
  VOICE_AUDIO_TEXTS,
  buildAudioPlan,
  isVoiceAudioActive,
  localPhone,
  parseVoiceAudioVoice,
  splitTextByAudio,
  voiceAudioFileName,
  voiceAudioKeysFor,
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
  assert.equal(VOICE_AUDIO_KEYS.length, 26); // 25 for every voice + the Maya-only lost-phone notice
});

test("every recorded phrase has its file in public/voice-prompts, for every voice that has it", async () => {
  const { existsSync } = await import("node:fs");
  for (const voice of ["female", "male", "alma", "maya"] as const) {
    for (const key of voiceAudioKeysFor(voice)) {
      assert.ok(existsSync(`public/voice-prompts/${voiceAudioFileName(key, voice)}.wav`), `${voice} ${key}`);
    }
  }
  assert.equal(voiceAudioKeysFor("maya").length, 26);
  for (const voice of ["female", "male", "alma"] as const) assert.equal(voiceAudioKeysFor(voice).length, 25);
});

test("lost-phone notice (owner 2026-12-16): Maya only, in front of the regular opening, number in words", () => {
  assert.deepEqual(VOICE_AUDIO_MAYA_ONLY_KEYS, ["lost_phone_notice"]);
  const notice = VOICE_AUDIO_TEXTS.lost_phone_notice;
  // Maya's plan plays the file, then the opening file, then the menu file: three files, nothing left to text-to-speech.
  const maya = buildAudioPlan("/", "", "maya");
  assert.deepEqual(splitTextByAudio(`${notice} ${VOICE_AUDIO_TEXTS.greeting} ${VOICE_AUDIO_TEXTS.menu_prompt_dtmf}`, maya.items), [
    { kind: "file", file: "sbp_my_lost_phone_notice" },
    { kind: "file", file: "sbp_my_greeting" },
    { kind: "file", file: "sbp_my_menu_prompt_dtmf" },
  ]);
  // Another voice has no such file, so the notice stays text (Yemot reads it) instead of pointing at a file that is not there.
  for (const voice of ["female", "male", "alma"] as const) {
    const plan = buildAudioPlan("/", "", voice);
    assert.ok(!plan.items.some((i) => i.file.includes("lost_phone_notice")), voice);
    const parts = splitTextByAudio(`${notice} ${VOICE_AUDIO_TEXTS.greeting}`, plan.items);
    assert.deepEqual(parts[0], { kind: "text", text: `${notice} ` });
  }
  assert.ok(notice.includes("אפס חמש שמונה, שלוש שתיים שבע, אפס אחת שמונה ארבע"));
  assert.ok(!/\d/.test(notice), "no raw digits: the number is spelled in words so it is read right");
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
  const added = ["greeting_night_late", "greeting_night_early", "no_choice", "silence_goodbye", "lost_phone_notice"];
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
