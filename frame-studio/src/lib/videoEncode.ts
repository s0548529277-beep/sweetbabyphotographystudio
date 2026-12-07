import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

// יצירת MP4 בלי הקלטה בזמן אמת: מציירים כל פריים, מקודדים ב-WebCodecs וכותבים MP4.
// לא תלוי בלשונית פעילה. אם הדפדפן לא תומך, הקוראת חוזרת להקלטה בזמן אמת.

export interface Mp4Probe { ok: boolean; vCodec: string; aCodec: 'aac' | 'opus' | null }

const SR = 48000;

export async function probeMp4(W: number, H: number, bps: number, wantAudio: boolean): Promise<Mp4Probe> {
  const none: Mp4Probe = { ok: false, vCodec: '', aCodec: null };
  try {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return none;
    const mbs = Math.ceil(W / 16) * Math.ceil(H / 16);
    const vCodec = mbs <= 3600 ? 'avc1.64001f' : 'avc1.640028';
    const v = await VideoEncoder.isConfigSupported({ codec: vCodec, width: W, height: H, bitrate: bps, framerate: 30 });
    if (!v.supported) return none;
    if (!wantAudio) return { ok: true, vCodec, aCodec: null };
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return none;
    for (const [name, codec] of [['aac', 'mp4a.40.2'], ['opus', 'opus']] as const) {
      const a = await AudioEncoder.isConfigSupported({ codec, sampleRate: SR, numberOfChannels: 2, bitrate: 128000 });
      if (a.supported) return { ok: true, vCodec, aCodec: name };
    }
    return none;
  } catch { return none; }
}

/** מכין את השמע לאורך הסרטון: דגימה ל-48 קילו, חזרה אם קצר, עוצמה ודעיכה */
export async function prepareAudio(src: AudioBuffer, total: number, vol: number, loop: boolean, fadeOut: boolean): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);
  const s = ctx.createBufferSource(); s.buffer = src; s.loop = loop;
  const g = ctx.createGain(); g.gain.value = vol;
  if (fadeOut) { g.gain.setValueAtTime(vol, Math.max(0, total - 1.6)); g.gain.linearRampToValueAtTime(0, total); }
  s.connect(g).connect(ctx.destination); s.start(0);
  return ctx.startRendering();
}

export interface EncodeArgs {
  W: number; H: number; total: number; bps: number; probe: Mp4Probe;
  draw: (ctx: CanvasRenderingContext2D, t: number) => void;
  audio?: AudioBuffer | null; // כבר ב-48 קילו, באורך הסרטון (prepareAudio)
  onProgress?: (p: number) => void; signal?: AbortSignal;
}

const yieldNow = () => new Promise<void>((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

export async function encodeMp4(a: EncodeArgs): Promise<Blob> {
  const fps = 30, frames = Math.round(a.total * fps);
  const canvas = document.createElement('canvas'); canvas.width = a.W; canvas.height = a.H;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const withAudio = !!a.audio && !!a.probe.aCodec;
  const muxer = new Muxer({
    target: new ArrayBufferTarget(), fastStart: 'in-memory',
    video: { codec: 'avc', width: a.W, height: a.H },
    ...(withAudio ? { audio: { codec: a.probe.aCodec!, numberOfChannels: 2, sampleRate: SR } } : {}),
  });
  let failure = null as Error | null;
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { failure = e as Error; } });
  venc.configure({ codec: a.probe.vCodec, width: a.W, height: a.H, bitrate: a.bps, framerate: fps });
  let aenc: AudioEncoder | null = null;
  if (withAudio) {
    aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { failure = e as Error; } });
    aenc.configure({ codec: a.probe.aCodec === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate: SR, numberOfChannels: 2, bitrate: 128000 });
    const L = a.audio!.getChannelData(0), R = a.audio!.numberOfChannels > 1 ? a.audio!.getChannelData(1) : L;
    const N = 4800;
    for (let i = 0; i < L.length; i += N) {
      const n = Math.min(N, L.length - i), buf = new Float32Array(n * 2);
      buf.set(L.subarray(i, i + n), 0); buf.set(R.subarray(i, i + n), n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SR) * 1e6), data: buf });
      aenc.encode(ad); ad.close();
    }
  }
  for (let i = 0; i < frames; i++) {
    if (a.signal?.aborted) { venc.close(); aenc?.close(); throw new Error('הוקלט וביטלת'); }
    if (failure) throw failure;
    a.draw(ctx, i / fps);
    const vf = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    venc.encode(vf, { keyFrame: i % 60 === 0 }); vf.close();
    while (venc.encodeQueueSize > 6) await yieldNow();
    if (i % 5 === 0) { a.onProgress?.(i / frames); await yieldNow(); }
  }
  await venc.flush(); venc.close();
  if (aenc) { await aenc.flush(); aenc.close(); }
  if (failure) throw failure;
  muxer.finalize();
  return new Blob([(muxer.target as ArrayBufferTarget).buffer], { type: 'video/mp4' });
}
