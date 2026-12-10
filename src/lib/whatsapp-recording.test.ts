import { describe, expect, test } from "bun:test";
import {
  baseMime,
  formatDuration,
  needsOggRemux,
  outgoingMime,
  pickRecordingMime,
  recordingExtension,
  recordingFileName,
} from "./whatsapp-recording";

describe("pickRecordingMime", () => {
  test("Firefox: ogg/opus for voice, nothing for video", () => {
    const firefox = (m: string) => m.startsWith("audio/ogg") || m.startsWith("video/webm") || m.startsWith("audio/webm");
    expect(pickRecordingMime("audio", firefox)).toBe("audio/ogg;codecs=opus");
    expect(pickRecordingMime("video", firefox)).toBeNull();
  });
  test("Chrome with AAC: voice still goes as webm re-wrapped to ogg (mp4 voice notes were refused by Meta), video as mp4", () => {
    const aac = (m: string) => m.includes("mp4a.40.2") || m.startsWith("audio/webm");
    expect(pickRecordingMime("audio", aac)).toBe("audio/webm;codecs=opus");
    expect(pickRecordingMime("video", aac)).toBe("video/mp4;codecs=avc1.42E01E,mp4a.40.2");
  });
  test("Safari (no ogg, no webm): mp4 with AAC is the last resort for voice", () => {
    const safari = (m: string) => m.includes("mp4a.40.2");
    expect(pickRecordingMime("audio", safari)).toBe("audio/mp4;codecs=mp4a.40.2");
  });
  test("Chrome without AAC (real Chrome 158 answers): voice falls back to webm to re-wrap, video is hidden", () => {
    const chromeLinux = (m: string) => m === "audio/mp4" || m === "video/mp4" || m === "video/mp4;codecs=avc1" || m.includes("webm");
    expect(pickRecordingMime("audio", chromeLinux)).toBe("audio/webm;codecs=opus");
    expect(pickRecordingMime("video", chromeLinux)).toBeNull();
  });
  test("a bare mp4 (Opus inside) is never picked", () => {
    expect(pickRecordingMime("audio", (m) => m === "audio/mp4")).toBeNull();
    expect(pickRecordingMime("video", (m) => m === "video/mp4")).toBeNull();
  });
  test("a throwing support check is treated as unsupported", () => {
    expect(pickRecordingMime("audio", () => { throw new Error("x"); })).toBeNull();
  });
});

describe("names and formats", () => {
  test("baseMime and extension", () => {
    expect(baseMime("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(recordingExtension("audio/ogg;codecs=opus")).toBe("ogg");
    expect(recordingExtension("audio/mp4")).toBe("m4a");
    expect(recordingExtension("audio/webm;codecs=opus")).toBe("ogg");
    expect(recordingExtension("video/mp4;codecs=avc1")).toBe("mp4");
    expect(needsOggRemux("audio/webm;codecs=opus")).toBe(true);
    expect(needsOggRemux("audio/ogg;codecs=opus")).toBe(false);
    expect(outgoingMime("audio/webm;codecs=opus")).toBe("audio/ogg");
  });
  test("file name is ASCII with date and time", () => {
    expect(recordingFileName("audio", "audio/ogg;codecs=opus", new Date(2026, 11, 9, 22, 5))).toBe("voice-20261209-2205.ogg");
    expect(recordingFileName("video", "video/mp4", new Date(2026, 0, 3, 9, 30))).toBe("video-20260103-0930.mp4");
  });
  test("duration", () => {
    expect(formatDuration(83)).toBe("1:23");
    expect(formatDuration(5)).toBe("0:05");
    expect(formatDuration(-3)).toBe("0:00");
  });
});
