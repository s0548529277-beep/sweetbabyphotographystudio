import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { opusPacketSamples, readWebmOpus, webmOpusToOgg } from "./webm-opus-to-ogg";

describe("opusPacketSamples", () => {
  test("20 ms CELT packet with one frame", () => {
    expect(opusPacketSamples(new Uint8Array([0xfc]))).toBe(960); // config 31, code 0
  });
  test("two frames (code 1) double it", () => {
    expect(opusPacketSamples(new Uint8Array([0xfd]))).toBe(1920);
  });
  test("code 3 reads the frame count from the next byte", () => {
    expect(opusPacketSamples(new Uint8Array([0xff, 3]))).toBe(2880);
  });
});

// These need ffmpeg / ffprobe (present in the dev sandbox); skipped where they are not installed.
const hasFfmpeg = (() => {
  try {
    execFileSync("ffprobe", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const describeWithFfmpeg: typeof describe = hasFfmpeg ? describe : ((() => {}) as unknown as typeof describe);
describeWithFfmpeg("webmOpusToOgg against ffmpeg", () => {
  const dir = "/tmp/webm-ogg-test";
  const probe = (file: string) =>
    JSON.parse(
      execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,codec_type,channels,sample_rate:format=format_name,duration", "-of", "json", file]).toString(),
    );
  const make = (name: string, args: string[]) => {
    execFileSync("mkdir", ["-p", dir]);
    const out = `${dir}/${name}.webm`;
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args, "-c:a", "libopus", out]);
    return out;
  };

  test("a 3 second ffmpeg webm becomes a valid ogg/opus of the same length", () => {
    const webm = make("sine", ["-f", "lavfi", "-i", "sine=frequency=440:duration=3"]);
    const ogg = webmOpusToOgg(new Uint8Array(readFileSync(webm)));
    writeFileSync(`${dir}/sine.ogg`, ogg);
    const info = probe(`${dir}/sine.ogg`);
    expect(info.format.format_name).toBe("ogg");
    expect(info.streams[0].codec_name).toBe("opus");
    expect(Math.abs(Number(info.format.duration) - 3)).toBeLessThan(0.1);
    // the whole file decodes without a single error
    const err = execFileSync("ffmpeg", ["-v", "error", "-i", `${dir}/sine.ogg`, "-f", "null", "-"], { stdio: ["ignore", "pipe", "pipe"] }).toString();
    expect(err).toBe("");
  });

  test("a long recording (many pages) stays valid", () => {
    const webm = make("long", ["-f", "lavfi", "-i", "sine=frequency=300:duration=75"]);
    const ogg = webmOpusToOgg(new Uint8Array(readFileSync(webm)));
    writeFileSync(`${dir}/long.ogg`, ogg);
    const info = probe(`${dir}/long.ogg`);
    expect(Math.abs(Number(info.format.duration) - 75)).toBeLessThan(0.2);
  });

  test("a real Chrome MediaRecorder webm (unknown-size segment) converts too", () => {
    const f = "/tmp/rectest/audioRec.webm";
    if (!existsSync(f)) return; // recorded by hand in headless Chrome, not part of the repo
    const ogg = webmOpusToOgg(new Uint8Array(readFileSync(f)));
    writeFileSync(`${dir}/chrome.ogg`, ogg);
    const info = probe(`${dir}/chrome.ogg`);
    expect(info.streams[0].codec_name).toBe("opus");
    expect(Number(info.format.duration)).toBeGreaterThan(2);
  });

  test("a file with no audio throws a readable error", () => {
    expect(() => readWebmOpus(new Uint8Array([1, 2, 3, 4]))).toThrow("לא נמצא אודיו");
  });
});
