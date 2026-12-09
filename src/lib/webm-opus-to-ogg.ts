// Re-wraps an Opus audio track recorded by the browser (webm, what Chrome's MediaRecorder writes) into an Ogg file, the
// container WhatsApp voice notes use. The Opus packets are copied untouched, nothing is re-encoded, so it is fast and lossless.
// No dependencies, runs in the browser and in Node (tested in webm-opus-to-ogg.test.ts against ffmpeg/ffprobe output).

const ID_SEGMENT = 0x18538067;
const ID_CLUSTER = 0x1f43b675;
const ID_BLOCKGROUP = 0xa0;
const ID_BLOCK = 0xa1;
const ID_SIMPLEBLOCK = 0xa3;
const ID_TRACKS = 0x1654ae6b;
const ID_TRACKENTRY = 0xae;
const ID_CODECPRIVATE = 0x63a2;
/** Master elements we step INTO (their children are read); sizes of these may be "unknown" in a live recording, so we never need their end. */
const ENTER = new Set([ID_SEGMENT, ID_CLUSTER, ID_BLOCKGROUP, ID_TRACKS, ID_TRACKENTRY]);

type Vint = { value: number; length: number; unknown: boolean };

/** EBML variable-size integer. `keepMarker` = element ids keep their length bits, sizes do not. */
function readVint(b: Uint8Array, pos: number, keepMarker: boolean): Vint | null {
  if (pos >= b.length) return null;
  const first = b[pos];
  if (first === 0) return null;
  let length = 1;
  let mask = 0x80;
  while (!(first & mask)) {
    length++;
    mask >>= 1;
  }
  if (pos + length > b.length) return null;
  let value = keepMarker ? first : first & (mask - 1);
  let allOnes = (first & (mask - 1)) === mask - 1;
  for (let i = 1; i < length; i++) {
    value = value * 256 + b[pos + i];
    if (b[pos + i] !== 0xff) allOnes = false;
  }
  return { value, length, unknown: !keepMarker && allOnes };
}

export type WebmOpus = { packets: Uint8Array[]; head: Uint8Array | null };

/** Reads the Opus packets (and the OpusHead from CodecPrivate when present) out of a webm file. Throws on a file with no audio packets. */
export function readWebmOpus(bytes: Uint8Array): WebmOpus {
  const packets: Uint8Array[] = [];
  let head: Uint8Array | null = null;
  let pos = 0;
  while (pos < bytes.length) {
    const id = readVint(bytes, pos, true);
    if (!id) break;
    const size = readVint(bytes, pos + id.length, false);
    if (!size) break;
    const dataStart = pos + id.length + size.length;
    if (ENTER.has(id.value)) {
      pos = dataStart;
      continue;
    }
    if (size.unknown) break;
    const end = dataStart + size.value;
    if (end > bytes.length) break;
    if (id.value === ID_SIMPLEBLOCK || id.value === ID_BLOCK) {
      const track = readVint(bytes, dataStart, false);
      if (track) {
        const flagsAt = dataStart + track.length + 2;
        const lacing = bytes[flagsAt] & 0x06;
        if (lacing === 0 && flagsAt + 1 <= end) packets.push(bytes.subarray(flagsAt + 1, end));
      }
    } else if (id.value === ID_CODECPRIVATE && size.value >= 19 && String.fromCharCode(...bytes.subarray(dataStart, dataStart + 8)) === "OpusHead") {
      head = bytes.slice(dataStart, end);
    }
    pos = end;
  }
  if (packets.length === 0) throw new Error("לא נמצא אודיו בהקלטה");
  return { packets, head };
}

const FRAME_SAMPLES_BY_CONFIG = (config: number): number => {
  // RFC 6716 table 2, samples at 48 kHz per frame
  if (config <= 11) return [480, 960, 1920, 2880][config % 4]; // SILK NB/MB/WB: 10, 20, 40, 60 ms
  if (config <= 15) return [480, 960][config % 2]; // hybrid: 10, 20 ms
  return [120, 240, 480, 960][config % 4]; // CELT: 2.5, 5, 10, 20 ms
};

/** Samples (at 48 kHz) one Opus packet holds, from its table-of-contents byte. */
export function opusPacketSamples(packet: Uint8Array): number {
  if (packet.length === 0) return 0;
  const toc = packet[0];
  const perFrame = FRAME_SAMPLES_BY_CONFIG(toc >> 3);
  const code = toc & 3;
  const frames = code === 0 ? 1 : code === 3 ? (packet[1] ?? 1) & 0x3f : 2;
  return perFrame * frames;
}

let crcTable: Uint32Array | null = null;
function oggCrc(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let r = i << 24;
      for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
      crcTable[i] = r >>> 0;
    }
  }
  let crc = 0;
  for (let i = 0; i < data.length; i++) crc = ((crc << 8) ^ crcTable[((crc >>> 24) ^ data[i]) & 0xff]) >>> 0;
  return crc >>> 0;
}

function oggPage(packets: Uint8Array[], headerType: number, granule: number, serial: number, seq: number): Uint8Array {
  const lacing: number[] = [];
  for (const p of packets) {
    let n = p.length;
    while (n >= 255) {
      lacing.push(255);
      n -= 255;
    }
    lacing.push(n);
  }
  const bodyLen = packets.reduce((a, p) => a + p.length, 0);
  const page = new Uint8Array(27 + lacing.length + bodyLen);
  const dv = new DataView(page.buffer);
  page.set([0x4f, 0x67, 0x67, 0x53, 0, headerType]); // "OggS", version 0, flags
  dv.setUint32(6, granule % 4294967296, true);
  dv.setUint32(10, Math.floor(granule / 4294967296), true);
  dv.setUint32(14, serial, true);
  dv.setUint32(18, seq, true);
  page[26] = lacing.length;
  page.set(lacing, 27);
  let off = 27 + lacing.length;
  for (const p of packets) {
    page.set(p, off);
    off += p.length;
  }
  dv.setUint32(22, oggCrc(page), true);
  return page;
}

function defaultOpusHead(): Uint8Array {
  const h = new Uint8Array(19);
  h.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64]); // "OpusHead"
  h[8] = 1; // version
  h[9] = 1; // mono
  new DataView(h.buffer).setUint16(10, 312, true); // pre-skip
  new DataView(h.buffer).setUint32(12, 48000, true); // original sample rate
  return h;
}

function opusTags(): Uint8Array {
  const vendor = new TextEncoder().encode("sweetbaby");
  const t = new Uint8Array(8 + 4 + vendor.length + 4);
  t.set([0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73]); // "OpusTags"
  const dv = new DataView(t.buffer);
  dv.setUint32(8, vendor.length, true);
  t.set(vendor, 12);
  dv.setUint32(12 + vendor.length, 0, true); // no user comments
  return t;
}

/** webm (Opus) -> ogg (Opus). Throws if the file has no audio packets. */
export function webmOpusToOgg(webm: Uint8Array, serial = 0x5b2c7d11): Uint8Array {
  const { packets, head } = readWebmOpus(webm);
  const pages: Uint8Array[] = [];
  let seq = 0;
  pages.push(oggPage([head ?? defaultOpusHead()], 0x02, 0, serial, seq++));
  pages.push(oggPage([opusTags()], 0x00, 0, serial, seq++));
  const preSkip = new DataView((head ?? defaultOpusHead()).buffer, (head ?? defaultOpusHead()).byteOffset).getUint16(10, true);
  let granule = preSkip;
  let i = 0;
  while (i < packets.length) {
    const group: Uint8Array[] = [];
    let segs = 0;
    while (i < packets.length) {
      const need = Math.floor(packets[i].length / 255) + 1;
      if (group.length >= 50 || segs + need > 255) break;
      group.push(packets[i]);
      segs += need;
      granule += opusPacketSamples(packets[i]);
      i++;
    }
    pages.push(oggPage(group, i >= packets.length ? 0x04 : 0x00, granule, serial, seq++));
  }
  const total = pages.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of pages) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}
