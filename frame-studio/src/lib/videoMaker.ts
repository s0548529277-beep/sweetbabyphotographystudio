import { drawCover } from './collage';

// סרטון מתמונות: ציור פריים לפי זמן, והקלטה של הציור לקובץ וידאו בדפדפן (בלי שרת).

export interface VideoFormat { id: string; label: string; w: number; h: number }
export const VIDEO_FORMATS: VideoFormat[] = [
  { id: 'story', label: 'סטורי / ריל (לאורך)', w: 1080, h: 1920 },
  { id: 'square', label: 'ריבוע', w: 1080, h: 1080 },
  { id: 'wide', label: 'לרוחב (מסך / טלוויזיה)', w: 1920, h: 1080 },
];
export const VIDEO_QUALITY = [
  { id: 'fast', label: 'מהיר (720)', scale: 2 / 3, bps: 5_000_000 },
  { id: 'hq', label: 'איכות (1080)', scale: 1, bps: 9_000_000 },
] as const;

export type Transition = 'fade' | 'slide' | 'none';

export interface VideoOpts {
  secPerPhoto: number;
  transition: Transition;
  transSec: number;
  kenBurns: boolean;
  intro: boolean;
  title: string;
  subtitle: string;
  endCard: boolean;
  endTitle: string;
  endSub: string;
  font: string;
  textColor: string;
  bg: string;
  logo?: ImageBitmap | null;
}

export const DEFAULT_VIDEO_OPTS: VideoOpts = {
  secPerPhoto: 3.2, transition: 'fade', transSec: 0.7, kenBurns: true,
  intro: true, title: '', subtitle: '', endCard: true, endTitle: '', endSub: '',
  font: 'Playpen Sans Hebrew', textColor: '#4A2F26', bg: '#F7F3EE', logo: null,
};

export interface Segment { kind: 'intro' | 'photo' | 'end'; start: number; end: number; photo: number }

const CARD_SEC = 2.6;

/** מקטעי ציר הזמן. מקטעים סמוכים חופפים בזמן המעבר, כך שהמעבר אינו מוסיף אורך מת. */
export function buildTimeline(nPhotos: number, o: Pick<VideoOpts, 'secPerPhoto' | 'transition' | 'transSec' | 'intro' | 'endCard'>): { segs: Segment[]; total: number } {
  const segs: Segment[] = [];
  const overlap = o.transition === 'none' ? 0 : Math.min(o.transSec, o.secPerPhoto * 0.45);
  let t = 0;
  const push = (kind: Segment['kind'], dur: number, photo: number) => {
    const start = segs.length ? Math.max(0, t - overlap) : 0;
    segs.push({ kind, start, end: start + dur, photo });
    t = start + dur;
  };
  if (o.intro) push('intro', CARD_SEC, -1);
  for (let i = 0; i < nPhotos; i++) push('photo', o.secPerPhoto, i);
  if (o.endCard) push('end', CARD_SEC, -1);
  return { segs, total: segs.length ? segs[segs.length - 1].end : 0 };
}

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawCard(ctx: CanvasRenderingContext2D, W: number, H: number, o: VideoOpts, title: string, sub: string, localT: number) {
  ctx.fillStyle = o.bg;
  ctx.fillRect(0, 0, W, H);
  const a = Math.min(1, Math.max(0, localT / 0.8));
  ctx.save();
  ctx.globalAlpha = ease(a);
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const maxW = W * 0.82;
  let y = H * 0.46;
  const logoH = H * 0.1;
  if (o.logo) {
    const lw = (o.logo.width / o.logo.height) * logoH;
    ctx.drawImage(o.logo, (W - Math.min(lw, W * 0.5)) / 2, y - H * 0.2, Math.min(lw, W * 0.5), (Math.min(lw, W * 0.5) / lw) * logoH);
    y += H * 0.02;
  }
  ctx.fillStyle = o.textColor;
  if (title) {
    let size = Math.min(W, H) * 0.12;
    ctx.font = `${size}px "${o.font}", sans-serif`;
    let lines = wrapLines(ctx, title, maxW);
    while (lines.length > 3 && size > 24) { size *= 0.9; ctx.font = `${size}px "${o.font}", sans-serif`; lines = wrapLines(ctx, title, maxW); }
    const lh = size * 1.18;
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y + (i - (lines.length - 1) / 2) * lh));
    y += (lines.length / 2) * lh + size * 0.55;
  }
  if (sub) {
    const size = Math.min(W, H) * 0.052;
    ctx.globalAlpha = ease(a) * 0.8;
    ctx.font = `${size}px "${o.font}", sans-serif`;
    sub.split(/\s*·\s*/).flatMap((part) => wrapLines(ctx, part, maxW)).forEach((l, i) => ctx.fillText(l, W / 2, y + i * size * 1.3));
  }
  ctx.restore();
}

function drawPhoto(ctx: CanvasRenderingContext2D, W: number, H: number, img: ImageBitmap, u: number, index: number, kenBurns: boolean, dx = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(dx, 0);
  const z = kenBurns ? (index % 2 === 0 ? 1 + 0.09 * u : 1.09 - 0.09 * u) : 1;
  const pan = kenBurns ? ((index % 3) - 1) * (u - 0.5) * 0.9 : 0;
  drawCover(ctx, img as unknown as CanvasImageSource & { width: number; height: number }, { x: 0, y: 0, w: W, h: H }, { zoom: z, dx: pan, dy: kenBurns ? (u - 0.5) * 0.4 * (index % 2 ? 1 : -1) : 0 }, 0);
  ctx.restore();
}

/** מצייר את הפריים בזמן t (שניות) על הקנבס. אותו ציור משמש לתצוגה ולהקלטה. */
export function renderFrame(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, tl: { segs: Segment[]; total: number }, imgs: ImageBitmap[], o: VideoOpts) {
  ctx.fillStyle = o.bg;
  ctx.fillRect(0, 0, W, H);
  const tt = Math.min(Math.max(0, t), Math.max(0, tl.total - 1e-3));
  tl.segs.forEach((s, si) => {
    if (tt < s.start || tt >= s.end) return;
    const u = (tt - s.start) / (s.end - s.start);
    const first = si === 0;
    const inT = !first && o.transition !== 'none' ? Math.min(1, (tt - s.start) / Math.max(0.01, Math.min(o.transSec, o.secPerPhoto * 0.45))) : 1;
    const p = ease(inT);
    const alpha = o.transition === 'fade' ? p : 1;
    const dx = o.transition === 'slide' ? (1 - p) * W : 0;
    ctx.save();
    if (s.kind === 'photo') {
      const img = imgs[s.photo];
      if (img) drawPhoto(ctx, W, H, img, u, s.photo, o.kenBurns, dx, alpha);
    } else {
      ctx.globalAlpha = alpha;
      ctx.translate(dx, 0);
      if (s.kind === 'intro') drawCard(ctx, W, H, o, o.title, o.subtitle, tt - s.start);
      else drawCard(ctx, W, H, o, o.endTitle, o.endSub, tt - s.start);
    }
    ctx.restore();
  });
}

export function pickRecorderType(): { mime: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: [string, 'mp4' | 'webm'][] = [
    ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1', 'mp4'], ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm'],
  ];
  for (const [mime, ext] of candidates) if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  return null;
}

export interface RenderArgs {
  imgs: ImageBitmap[]; opts: VideoOpts; format: VideoFormat; scale: number; bps: number;
  music?: File | null; musicVol?: number;
  onProgress?: (p: number) => void; signal?: AbortSignal;
}

/** מקליט את הסרטון בזמן אמת (אורך ההקלטה = אורך הסרטון). הלשונית חייבת להישאר פתוחה ופעילה. */
export async function renderVideo(a: RenderArgs): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const type = pickRecorderType();
  if (!type) throw new Error('הדפדפן הזה לא יודע להקליט וידאו. מומלץ Chrome או Edge.');
  const W = Math.round((a.format.w * a.scale) / 2) * 2, H = Math.round((a.format.h * a.scale) / 2) * 2;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const tl = buildTimeline(a.imgs.length, a.opts);
  if (!tl.total) throw new Error('אין תמונות בסרטון');
  renderFrame(ctx, W, H, 0, tl, a.imgs, a.opts);
  const stream = canvas.captureStream(30);

  let ac: AudioContext | null = null;
  let src: AudioBufferSourceNode | null = null;
  if (a.music) {
    ac = new AudioContext();
    const buf = await ac.decodeAudioData(await a.music.arrayBuffer());
    const gain = ac.createGain();
    const vol = Math.min(1, Math.max(0, a.musicVol ?? 0.7));
    gain.gain.value = vol;
    src = ac.createBufferSource();
    src.buffer = buf; src.loop = true;
    const dest = ac.createMediaStreamDestination();
    src.connect(gain).connect(dest);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    await ac.resume();
    gain.gain.setValueAtTime(vol, ac.currentTime + Math.max(0, tl.total - 1.6));
    gain.gain.linearRampToValueAtTime(0, ac.currentTime + tl.total);
  }

  const rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: a.bps });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>((res) => { rec.onstop = () => res(); });
  rec.start(500);
  src?.start();
  const t0 = performance.now();
  let aborted = false;

  await new Promise<void>((resolve) => {
    const tick = () => {
      if (a.signal?.aborted) { aborted = true; resolve(); return; }
      const t = (performance.now() - t0) / 1000;
      renderFrame(ctx, W, H, t, tl, a.imgs, a.opts);
      a.onProgress?.(Math.min(1, t / tl.total));
      if (t >= tl.total) { resolve(); return; }
      requestAnimationFrame(tick);
    };
    tick();
  });
  await new Promise((r) => setTimeout(r, 250)); // פריים אחרון נכנס להקלטה
  rec.stop();
  await done;
  try { src?.stop(); await ac?.close(); } catch { /* כבר נעצר */ }
  stream.getTracks().forEach((tr) => tr.stop());
  if (aborted) throw new Error('הוקלט וביטלת');
  return { blob: new Blob(chunks, { type: type.mime.split(';')[0] }), ext: type.ext };
}


export interface RecordArgs {
  W: number; H: number; total: number; bps: number;
  draw: (ctx: CanvasRenderingContext2D, t: number) => void;
  audio?: AudioBuffer | null; music?: File | null; musicVol?: number;
  onProgress?: (p: number) => void; signal?: AbortSignal;
}

/** מקליט קנבס שמצויר לפי זמן (ועוד פס קול מוכן, או קובץ שמע), בזמן אמת */
export async function recordCanvas(a: RecordArgs): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const type = pickRecorderType();
  if (!type) throw new Error('הדפדפן הזה לא יודע להקליט וידאו. מומלץ Chrome או Edge.');
  const canvas = document.createElement('canvas');
  canvas.width = a.W; canvas.height = a.H;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  a.draw(ctx, 0);
  const stream = canvas.captureStream(30);
  let ac: AudioContext | null = null;
  let src: AudioBufferSourceNode | null = null;
  const vol = Math.min(1, Math.max(0, a.musicVol ?? 0.8));
  if (a.audio || a.music) {
    ac = new AudioContext();
    const buf = a.audio ?? await ac.decodeAudioData(await a.music!.arrayBuffer());
    const gain = ac.createGain(); gain.gain.value = vol;
    src = ac.createBufferSource(); src.buffer = buf; src.loop = !a.audio;
    const dest = ac.createMediaStreamDestination();
    src.connect(gain).connect(dest);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    await ac.resume();
    if (!a.audio) { gain.gain.setValueAtTime(vol, ac.currentTime + Math.max(0, a.total - 1.6)); gain.gain.linearRampToValueAtTime(0, ac.currentTime + a.total); }
  }
  const rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: a.bps });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>((res) => { rec.onstop = () => res(); });
  rec.start(500);
  src?.start();
  const t0 = performance.now();
  let aborted = false;
  await new Promise<void>((resolve) => {
    const tick = () => {
      if (a.signal?.aborted) { aborted = true; resolve(); return; }
      const t = (performance.now() - t0) / 1000;
      a.draw(ctx, Math.min(t, a.total));
      a.onProgress?.(Math.min(1, t / a.total));
      if (t >= a.total) { resolve(); return; }
      requestAnimationFrame(tick);
    };
    tick();
  });
  await new Promise((r) => setTimeout(r, 250));
  rec.stop();
  await done;
  try { src?.stop(); await ac?.close(); } catch { /* כבר נעצר */ }
  stream.getTracks().forEach((tr) => tr.stop());
  if (aborted) throw new Error('הוקלט וביטלת');
  return { blob: new Blob(chunks, { type: type.mime.split(';')[0] }), ext: type.ext };
}
