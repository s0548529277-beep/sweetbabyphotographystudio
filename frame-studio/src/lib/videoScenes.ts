// מנוע ציור לתבניות וידאו: סצנות, מעברים ואפקטים. הכול נצבע על קנבס, פריים לפי זמן.
import { rampTimes } from './videoTiming';

type C = CanvasRenderingContext2D;
export type Img = ImageBitmap | HTMLCanvasElement;

export interface Theme {
  bg: string; bg2: string; ink: string; soft: string; accent: string;
  he: string; en: string; script: string; dark?: boolean; palette: string[];
  grad?: [string, string]; glows?: string[]; light?: boolean;
}
export interface TplInput {
  name: string; nameEn: string; gender: 'boy' | 'girl'; date: string; age: string;
  line1: string; line2: string; line3: string;
}
export interface Assets { imgs: Img[]; logo: ImageBitmap | null; brand: string; phone: string }
export type TransKind = 'none' | 'fade' | 'slideL' | 'slideR' | 'slideU' | 'slideD' | 'whip' | 'zoomIn' | 'zoomOut' | 'circle' | 'diag' | 'flash' | 'blur' | 'whipH' | 'glitch' | 'zoomBlur' | 'wipeR' | 'wipeL';
export interface Scene { kind: string; t0: number; t1: number; in?: TransKind; inDur?: number; out?: number; p: any }
export interface Plan { id: string; total: number; bpm: number; theme: Theme; scenes: Scene[] }

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const eIO = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const eO = (x: number) => 1 - Math.pow(1 - x, 3);
export const eOB = (x: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const isHeb = (s: string) => /[֐-׿]/.test(s);

function rng(seed: number) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function rr(c: C, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y); c.lineTo(x + w - k, y); c.quadraticCurveTo(x + w, y, x + w, y + k);
  c.lineTo(x + w, y + h - k); c.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  c.lineTo(x + k, y + h); c.quadraticCurveTo(x, y + h, x, y + h - k);
  c.lineTo(x, y + k); c.quadraticCurveTo(x, y, x + k, y); c.closePath();
}
function archPath(c: C, x: number, y: number, w: number, h: number) {
  const r = w / 2;
  c.beginPath();
  c.moveTo(x, y + h); c.lineTo(x, y + r); c.arc(x + r, y + r, r, Math.PI, 0); c.lineTo(x + w, y + h); c.closePath();
}

export function cover(c: C, img: Img, x: number, y: number, w: number, h: number, zoom = 1, px = 0, py = 0) {
  const iw = img.width, ih = img.height;
  const s = Math.max(w / iw, h / ih) * Math.max(1, zoom);
  const dw = iw * s, dh = ih * s;
  const sx = Math.max(0, dw - w), sy = Math.max(0, dh - h);
  c.drawImage(img, x - sx / 2 - (px * sx) / 2, y - sy / 2 - (py * sy) / 2, dw, dh);
}

const smallCache = new WeakMap<object, Map<string, HTMLCanvasElement>>();
function frosted(img: Img, w: number, h: number): HTMLCanvasElement {
  let m = smallCache.get(img);
  if (!m) { m = new Map(); smallCache.set(img, m); }
  const key = `${w}x${h}`;
  let cv = m.get(key);
  if (!cv) {
    const a = document.createElement('canvas'); a.width = Math.max(8, Math.round(w / 6)); a.height = Math.max(8, Math.round(h / 6));
    cover(a.getContext('2d')!, img, 0, 0, a.width, a.height, 1.2);
    cv = document.createElement('canvas'); cv.width = Math.max(6, Math.round(w / 16)); cv.height = Math.max(6, Math.round(h / 16));
    const cc = cv.getContext('2d')!; cc.imageSmoothingQuality = 'high'; cc.drawImage(a, 0, 0, cv.width, cv.height);
    m.set(key, cv);
  }
  return cv;
}

let noiseTile: HTMLCanvasElement | null = null;
function noise(): HTMLCanvasElement {
  if (noiseTile) return noiseTile;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d')!, d = x.createImageData(256, 256), r = rng(7);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.floor(r() * 255); d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  return (noiseTile = c);
}

// ---------- טקסט ----------
interface Line { text: string; font?: 'he' | 'en' | 'script' | string; size?: number; y?: number; x?: number; color?: string; anim?: string; delay?: number; dur?: number; weight?: number | string; style?: string; ls?: number; w?: number; shadow?: boolean; grad?: [string, string]; glow?: string; step?: number; sx?: number }
const MARKS = /(?=[^֑-ׇ])/;

function famOf(T: Theme, f?: string) { return f === 'he' || !f ? T.he : f === 'en' ? T.en : f === 'script' ? T.script : f; }
function setFont(c: C, style: string, weight: number | string, px: number, fam: string) { c.font = `${style} ${weight} ${Math.round(px)}px "${fam}", "Heebo", sans-serif`; }

function drawLine(c: C, W: number, H: number, l: number, d: number, g: number, ln: Line, T: Theme, fadeOut: number) {
  const S = Math.min(W, H);
  const text = ln.text;
  if (!text) return;
  const delay = ln.delay ?? 0, dur = ln.dur ?? 0.9;
  const a = clamp((l - delay) / dur);
  if (l < delay) return;
  const fam = famOf(T, ln.font);
  const weight = ln.weight ?? 400, style = ln.style ?? 'normal';
  const anim = ln.anim ?? 'fade';
  let px = (ln.size ?? 0.07) * S;
  const maxW = Math.min(W * 0.88, S * 1.3);
  const ls = (ln.ls ?? 0) * S;
  (c as any).letterSpacing = ls ? `${ls}px` : '0px';
  setFont(c, style, weight, px, fam);
  let w = c.measureText(text).width;
  if (anim !== 'vert' && w > maxW) { px *= maxW / w; setFont(c, style, weight, px, fam); w = c.measureText(text).width; }
  const heb = isHeb(text);
  c.direction = heb ? 'rtl' : 'ltr';
  c.textBaseline = 'middle';
  const cx = (ln.x ?? 0.5) * W, cy = (ln.y ?? 0.5) * H;
  const col = ln.color ?? T.ink;
  const outA = fadeOut > 0 ? clamp((d - l) / fadeOut) : 1;
  const fillAt = (x: number, y: number) => {
    if (ln.grad) { const gr = c.createLinearGradient(x - w / 2, y, x + w / 2, y); gr.addColorStop(0, ln.grad[0]); gr.addColorStop(1, ln.grad[1]); c.fillStyle = gr; } else c.fillStyle = col;
  };
  c.save();
  c.globalAlpha = outA;
  c.fillStyle = col;
  if (ln.shadow) { c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = px * 0.25; c.shadowOffsetY = px * 0.06; }
  if (ln.glow) { c.shadowColor = ln.glow; c.shadowBlur = px * 0.38; c.shadowOffsetY = 0; }
  c.textAlign = 'center';
  if (anim === 'fade') { c.globalAlpha *= eIO(a); fillAt(cx, cy); c.fillText(text, cx, cy); }
  else if (anim === 'rise') { c.globalAlpha *= eO(a); fillAt(cx, cy); c.fillText(text, cx, cy + (1 - eO(a)) * S * 0.04); }
  else if (anim === 'pop') { const s = lerp(0.6, 1, eOB(a)); c.globalAlpha *= clamp(0.3 + a * 3); c.translate(cx, cy); c.scale(s, s); fillAt(0, 0); c.fillText(text, 0, 0); }
  else if (anim === 'slam') { const k = eO(clamp((l - delay) / 0.28)); const s = lerp(1.7, 1, k); c.globalAlpha *= clamp(0.35 + k * 2); c.translate(cx, cy); c.scale(s, s); fillAt(0, 0); c.fillText(text, 0, 0); }
  else if (anim === 'blur') { const k = eIO(a); try { c.filter = `blur(${((1 - k) * 0.03 * S).toFixed(1)}px)`; } catch { /* ללא תמיכה */ } c.globalAlpha *= k; fillAt(cx, cy); c.fillText(text, cx, cy); c.filter = 'none'; }
  else if (anim === 'whip') {
    // נכנס מהצד במהירות, עם שובל טשטוש אופקי, ונעצר
    const k = clamp((l - delay) / Math.max(0.2, ln.dur ?? 0.5)), e = eO(k), dir = ln.sx ?? 1;
    const dx = dir * (1 - e) * W * 0.85;
    if (k < 1) for (let i = 8; i >= 1; i--) { c.globalAlpha = outA * 0.13 * (1 - k) * (1 - i / 9) * 1.5; fillAt(cx + dx, cy); c.fillText(text, cx + dx + dir * i * W * 0.026 * (1 - k), cy); }
    c.globalAlpha = outA * clamp(k * 4); fillAt(cx + dx, cy); c.fillText(text, cx + dx, cy);
  } else if (anim === 'smear') {
    const k = eIO(clamp((l - delay) / Math.max(0.25, ln.dur ?? 0.55)));
    c.translate(cx, cy); c.scale(1 + (1 - k) * 0.55, 1);
    try { c.filter = `blur(${((1 - k) * 0.04 * S).toFixed(1)}px)`; } catch { /* ללא תמיכה */ }
    c.globalAlpha *= clamp(k * 2.5); fillAt(0, 0); c.fillText(text, 0, 0); c.filter = 'none';
  } else if (anim === 'zoom') {
    const k = eO(clamp((l - delay) / Math.max(0.25, ln.dur ?? 0.5))); const s = lerp(2.3, 1, k);
    c.translate(cx, cy); c.scale(s, s);
    try { c.filter = `blur(${((1 - k) * 0.03 * S).toFixed(1)}px)`; } catch { /* ללא תמיכה */ }
    c.globalAlpha *= clamp(0.3 + k * 2.2); fillAt(0, 0); c.fillText(text, 0, 0); c.filter = 'none';
  } else if (anim === 'glitch') {
    const k = clamp((l - delay) / Math.max(0.2, ln.dur ?? 0.5));
    if (k < 1) {
      const f = Math.floor((l - delay) * 30), r = rng(f * 7 + 3);
      c.globalCompositeOperation = 'lighter';
      for (const [colr, sg] of [['#ff2d6f', -1], ['#25e8ff', 1]] as const) { c.globalAlpha = outA * 0.55 * (1 - k); c.fillStyle = colr; c.fillText(text, cx + sg * S * 0.014 * (1 + r()), cy); }
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = outA * clamp(0.45 + (l - delay) * 9);
      for (let i = 0; i < 4; i++) { c.save(); c.beginPath(); c.rect(0, cy - px + i * px * 0.5, W, px * 0.5); c.clip(); fillAt(cx, cy); c.fillText(text, cx + (r() - 0.5) * S * 0.06 * (1 - k), cy); c.restore(); }
    } else { fillAt(cx, cy); c.fillText(text, cx, cy); }
  } else if (anim === 'vert') {
    const chars = text.split(MARKS).filter(Boolean), stp = ln.step ?? 0.2;
    const cap = Math.min(px, (H * 0.68) / (chars.length * 1.3)); if (cap < px) { px = cap; setFont(c, style, weight, px, fam); }
    const lh = px * 1.3, total = lh * (chars.length - 1);
    c.direction = 'ltr';
    chars.forEach((ch, i) => {
      const k = clamp(((l - delay) - i * stp) / 0.35); if (k <= 0) return; const e = eOB(k);
      c.save(); c.globalAlpha = outA * clamp(k * 3); c.translate(cx, cy - total / 2 + i * lh); c.scale(lerp(0.4, 1, e), lerp(0.4, 1, e));
      if (ln.grad) c.fillStyle = i === chars.length - 1 ? ln.grad[1] : ln.grad[0]; else c.fillStyle = col;
      c.fillText(ch, 0, 0); c.restore();
    });
  } else if (anim === 'wipe') {
    const k = eIO(a);
    c.beginPath();
    if (heb) c.rect(cx + w / 2 - w * k - px * 0.3, cy - px, w * k + px * 0.6, px * 2); else c.rect(cx - w / 2 - px * 0.3, cy - px, w * k + px * 0.6, px * 2);
    c.clip();
    fillAt(cx, cy); c.fillText(text, cx, cy);
  } else if (anim === 'type') {
    const n = Math.floor(clamp(a) * text.length);
    c.textAlign = heb ? 'right' : 'left';
    const shown = text.slice(0, n);
    const x0 = heb ? cx + w / 2 : cx - w / 2;
    c.fillText(shown, x0, cy);
    if (Math.floor(g * 2.2) % 2 === 0 && a < 1.5) { const sw = c.measureText(shown).width; c.fillRect(heb ? x0 - sw - px * 0.1 : x0 + sw + px * 0.08, cy - px * 0.45, Math.max(2, px * 0.05), px * 0.9); }
  } else if (anim === 'letters') {
    const chars = text.split(MARKS).filter(Boolean);
    const n = chars.length;
    c.direction = 'ltr'; c.textAlign = heb ? 'right' : 'left';
    let acc = '';
    for (let i = 0; i < n; i++) {
      const k = clamp(((l - delay) - (i / n) * dur * 0.7) / (dur * 0.5));
      const pre = c.measureText(acc).width;
      if (k > 0) {
        const x = heb ? cx + w / 2 - pre : cx - w / 2 + pre;
        c.globalAlpha = outA * eO(k);
        c.fillText(chars[i], x, cy + (1 - eO(k)) * S * 0.03);
      }
      acc += chars[i];
    }
  }
  c.restore();
  (c as any).letterSpacing = '0px';
}

// ---------- רקעים ואפקטים ----------
function drawBg(c: C, W: number, H: number, g: number, p: any, T: Theme) {
  const type = p.type ?? 'grad';
  if (type === 'solid') { c.fillStyle = p.c1 ?? T.bg; c.fillRect(0, 0, W, H); return; }
  if (type === 'grad') {
    const gr = c.createLinearGradient(0, 0, W * 0.25, H);
    gr.addColorStop(0, p.c1 ?? T.bg); gr.addColorStop(1, p.c2 ?? T.bg2);
    c.fillStyle = gr; c.fillRect(0, 0, W, H); return;
  }
  if (type === 'paper') {
    c.fillStyle = p.c1 ?? T.bg; c.fillRect(0, 0, W, H);
    c.save(); c.globalAlpha = 0.05; c.globalCompositeOperation = 'multiply';
    const pat = c.createPattern(noise(), 'repeat'); if (pat) { c.fillStyle = pat; c.fillRect(0, 0, W, H); }
    c.restore(); return;
  }
  if (type === 'move') {
    c.fillStyle = p.c1 ?? T.bg; c.fillRect(0, 0, W, H);
    const cols: string[] = p.colors ?? [T.bg2, T.accent, T.soft];
    cols.forEach((col, i) => {
      const x = W * (0.5 + 0.42 * Math.sin(g * 0.21 + i * 2.1)), y = H * (0.5 + 0.4 * Math.cos(g * 0.17 + i * 1.7)), r = Math.max(W, H) * (0.55 + 0.1 * Math.sin(g * 0.3 + i));
      const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col + 'cc'); gr.addColorStop(1, col + '00');
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
    });
  }
  if (type === 'glow') {
    // רקע כהה עם זוהר צבעוני שנע לאט, רשת עדינה וחלקיקים (הסגנון הקינטי)
    const S = Math.min(W, H);
    c.fillStyle = p.c1 ?? T.bg; c.fillRect(0, 0, W, H);
    const gl: string[] = p.glows ?? [T.accent, T.bg2];
    const pos = [[0.86 + 0.05 * Math.sin(g * 0.35), 0.06 + 0.04 * Math.cos(g * 0.3)], [0.1 + 0.05 * Math.cos(g * 0.28), 0.93 + 0.03 * Math.sin(g * 0.4)], [0.5 + 0.22 * Math.sin(g * 0.2), 0.5 + 0.16 * Math.cos(g * 0.25)]];
    gl.slice(0, 3).forEach((col, i) => {
      const r = Math.max(W, H) * (i === 2 ? 0.5 : 0.72);
      const gr = c.createRadialGradient(pos[i][0] * W, pos[i][1] * H, 0, pos[i][0] * W, pos[i][1] * H, r);
      gr.addColorStop(0, col + (i === 2 ? '66' : 'bb')); gr.addColorStop(1, col + '00'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
    });
    if (p.grid !== false) {
      c.save(); c.strokeStyle = `rgba(${p.gridRgb ?? '255,255,255'},${p.gridA ?? 0.045})`; c.lineWidth = 1;
      const st = S * 0.09; c.beginPath();
      for (let x = (W / 2) % st; x < W; x += st) { c.moveTo(x, 0); c.lineTo(x, H); }
      for (let y = (H / 2) % st; y < H; y += st) { c.moveTo(0, y); c.lineTo(W, y); }
      c.stroke(); c.restore();
    }
    c.save(); c.fillStyle = p.dotColor ?? '#ffffff';
    for (const q of parts(p.seed ?? 5, p.dots ?? 38)) {
      const tw = 0.25 + 0.75 * Math.abs(Math.sin(g * q.sp * 0.9 + q.ph)), y = ((q.y - g * 0.006 * q.sp) % 1 + 1) % 1;
      c.globalAlpha = tw * (0.25 + q.k * 0.5) * (p.dotA ?? 1); c.beginPath(); c.arc(q.x * W, y * H, Math.max(1, S * (0.0018 + q.r * 0.0035)), 0, 6.3); c.fill();
    }
    c.restore();
  }
}

function star(c: C, x: number, y: number, r: number) {
  c.beginPath();
  c.moveTo(x, y - r); c.quadraticCurveTo(x + r * 0.12, y - r * 0.12, x + r, y); c.quadraticCurveTo(x + r * 0.12, y + r * 0.12, x, y + r);
  c.quadraticCurveTo(x - r * 0.12, y + r * 0.12, x - r, y); c.quadraticCurveTo(x - r * 0.12, y - r * 0.12, x, y - r); c.closePath(); c.fill();
}
function heart(c: C, x: number, y: number, s: number) {
  c.beginPath();
  c.moveTo(x, y + s * 0.35);
  c.bezierCurveTo(x - s * 0.7, y - s * 0.1, x - s * 0.35, y - s * 0.6, x, y - s * 0.2);
  c.bezierCurveTo(x + s * 0.35, y - s * 0.6, x + s * 0.7, y - s * 0.1, x, y + s * 0.35); c.fill();
}

const partCache = new Map<string, { x: number; y: number; r: number; ph: number; sp: number; k: number }[]>();
function parts(seed: number, n: number) {
  const key = `${seed}:${n}`;
  let a = partCache.get(key);
  if (!a) { const r = rng(seed); a = Array.from({ length: n }, () => ({ x: r(), y: r(), r: r(), ph: r() * 6.28, sp: 0.5 + r(), k: r() })); partCache.set(key, a); }
  return a;
}

function drawFx(c: C, W: number, H: number, l: number, d: number, g: number, p: any, T: Theme) {
  const S = Math.min(W, H);
  const fade = Math.min(1, l / 0.7, (d - l) / 0.7);
  const type: string = p.type;
  c.save();
  c.globalAlpha = Math.max(0, fade) * (p.a ?? 1);
  if (type === 'stars') {
    c.fillStyle = p.color ?? '#fff';
    for (const s of parts(p.seed ?? 3, p.n ?? 40)) { const tw = 0.4 + 0.6 * Math.abs(Math.sin(g * s.sp * 1.4 + s.ph)); c.globalAlpha = Math.max(0, fade) * tw * (p.a ?? 0.8) * (0.4 + s.k * 0.6); star(c, s.x * W, s.y * H, S * (0.006 + s.r * 0.016)); }
  } else if (type === 'bokeh') {
    const cols: string[] = p.colors ?? ['#ffffff'];
    c.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
    for (const s of parts(p.seed ?? 5, p.n ?? 14)) {
      const y = ((s.y - g * 0.012 * s.sp) % 1 + 1) % 1, x = s.x + Math.sin(g * 0.3 * s.sp + s.ph) * 0.03, r = S * (0.03 + s.r * 0.07);
      const gr = c.createRadialGradient(x * W, y * H, 0, x * W, y * H, r);
      const col = cols[Math.floor(s.k * cols.length) % cols.length];
      gr.addColorStop(0, col + 'aa'); gr.addColorStop(0.7, col + '55'); gr.addColorStop(1, col + '00');
      c.globalAlpha = Math.max(0, fade) * (p.a ?? 0.7); c.fillStyle = gr; c.beginPath(); c.arc(x * W, y * H, r, 0, 6.3); c.fill();
    }
  } else if (type === 'confetti') {
    const cols: string[] = p.colors ?? T.palette;
    const bursts: number[] = p.bursts ?? [0];
    const items = parts(p.seed ?? 11, p.n ?? 80);
    for (const b of bursts) {
      const tt = g - b; if (tt < 0 || tt > 4.2) continue;
      items.forEach((s, i) => {
        const ang = -Math.PI / 2 + (s.x - 0.5) * 2.6, v = (0.55 + s.r * 0.9) * S * 1.1;
        const x = W * (p.ox ?? 0.5) + Math.cos(ang) * v * tt * (1 - tt * 0.1) + Math.sin(tt * 3 + s.ph) * S * 0.02;
        const y = H * (p.oy ?? 0.55) + Math.sin(ang) * v * tt + 0.5 * S * 1.7 * tt * tt;
        c.save(); c.translate(x, y); c.rotate(tt * (2 + s.sp * 5) + s.ph); c.globalAlpha = Math.max(0, fade) * clamp(1 - (tt - 3) / 1.2);
        c.fillStyle = cols[i % cols.length]; const w = S * (0.012 + s.k * 0.014); c.fillRect(-w / 2, -w / 4, w, w / 2); c.restore();
      });
    }
  } else if (type === 'hearts') {
    c.fillStyle = p.color ?? T.accent;
    for (const s of parts(p.seed ?? 9, p.n ?? 12)) { const y = ((1.1 - (g * 0.035 * s.sp + s.y)) % 1.2 + 1.2) % 1.2 - 0.1; c.globalAlpha = Math.max(0, fade) * 0.55 * (0.4 + s.k * 0.6); heart(c, (s.x + Math.sin(g * 0.8 * s.sp + s.ph) * 0.03) * W, y * H, S * (0.025 + s.r * 0.03)); }
  } else if (type === 'sparkle') {
    c.fillStyle = p.color ?? '#fff';
    for (const s of parts(p.seed ?? 21, p.n ?? 10)) { const ph = ((g * 0.35 * s.sp + s.ph) % 3) / 3; const k = Math.sin(ph * Math.PI); if (ph > 0.6) continue; c.globalAlpha = Math.max(0, fade) * clamp(k * 1.6); star(c, s.x * W, s.y * H, S * (0.02 + s.r * 0.035) * (0.5 + k)); }
  } else if (type === 'lightleak') {
    const times: number[] = p.times ?? [];
    let k = 0; for (const t0 of times) { const tt = g - t0; if (tt >= 0 && tt < 1.2) k = Math.max(k, Math.sin((tt / 1.2) * Math.PI)); }
    if (p.always) k = 0.55 + 0.25 * Math.sin(g * 0.8);
    if (k > 0) { c.globalCompositeOperation = 'screen'; const x = W * (0.2 + 0.6 * ((g * 0.13) % 1)); const gr = c.createRadialGradient(x, H * 0.3, 0, x, H * 0.3, Math.max(W, H) * 0.7); gr.addColorStop(0, (p.color ?? '#ff9a4a') + 'cc'); gr.addColorStop(1, (p.color ?? '#ff9a4a') + '00'); c.globalAlpha = k * (p.a ?? 0.6); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
  } else if (type === 'grain') {
    c.globalAlpha = p.a ?? 0.07; c.globalCompositeOperation = p.blend ?? 'source-over';
    const f = Math.floor(g * 24), r = rng(f * 13 + 1);
    c.translate(-Math.floor(r() * 256), -Math.floor(r() * 256));
    const pat = c.createPattern(noise(), 'repeat'); if (pat) { c.fillStyle = pat; c.fillRect(0, 0, W + 256, H + 256); }
  } else if (type === 'vignette') {
    const gr = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(${p.rgb ?? '0,0,0'},${p.v ?? 0.5})`); c.globalAlpha = 1; c.fillStyle = gr; c.fillRect(0, 0, W, H);
  } else if (type === 'letterbox') {
    const hh = H * (p.h ?? 0.09) * eIO(clamp(l / 1.2)); c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(0, 0, W, hh); c.fillRect(0, H - hh, W, hh);
  } else if (type === 'dust') {
    const f = Math.floor(g * 12), r = rng(f * 31 + 5);
    c.fillStyle = '#fff'; c.globalAlpha = 0.5;
    for (let i = 0; i < 14; i++) { const x = r() * W, y = r() * H, s = r() * S * 0.006 + 1; c.beginPath(); c.arc(x, y, s, 0, 6.3); c.fill(); }
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.2; if (r() < 0.5) { const x = r() * W; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + (r() - 0.5) * 20, H); c.stroke(); }
    c.globalAlpha = 1; c.fillStyle = `rgba(0,0,0,${(0.04 * r()).toFixed(3)})`; c.fillRect(0, 0, W, H);
  } else if (type === 'balloons') {
    const cols: string[] = p.colors ?? T.palette;
    for (const s of parts(p.seed ?? 17, p.n ?? 9)) {
      const cyc = 9 + s.sp * 4, tt = (g + s.ph * 3) % cyc, y = 1.15 - (tt / cyc) * 1.4, x = s.x * 0.9 + 0.05 + Math.sin(tt * 0.9 + s.ph) * 0.02, r = S * (0.045 + s.r * 0.03);
      const col = cols[Math.floor(s.k * cols.length) % cols.length];
      c.globalAlpha = Math.max(0, fade) * 0.9; c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x * W, y * H + r * 1.25); c.quadraticCurveTo(x * W + r * 0.4, y * H + r * 2.6, x * W, y * H + r * 3.4); c.stroke();
      c.fillStyle = col; c.beginPath(); c.ellipse(x * W, y * H, r, r * 1.18, 0, 0, 6.3); c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(x * W - r * 0.35, y * H - r * 0.42, r * 0.2, r * 0.32, -0.5, 0, 6.3); c.fill();
    }
  } else if (type === 'bunting') {
    const cols: string[] = p.colors ?? T.palette; const n = 9;
    c.globalAlpha = Math.max(0, fade) * eO(clamp(l / 1.2));
    c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 2; c.beginPath(); for (let i = 0; i <= 40; i++) { const x = (i / 40) * W, y = H * 0.03 + Math.sin((i / 40) * Math.PI) * H * 0.035; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, x = f * W, y = H * 0.03 + Math.sin(f * Math.PI) * H * 0.035, sw = Math.sin(g * 1.6 + i) * 0.04, w = (W / n) * 0.8; c.save(); c.translate(x, y); c.rotate(sw); c.fillStyle = cols[i % cols.length]; c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(w / 2, 0); c.lineTo(0, w * 1.15); c.closePath(); c.fill(); c.restore(); }
  } else if (type === 'flash') {
    let k = 0; for (const t0 of p.times ?? []) { const tt = g - t0; if (tt >= 0) k = Math.max(k, Math.exp(-tt * (p.rate ?? 9))); }
    if (k > 0.01) { c.globalAlpha = k * (p.a ?? 0.8); c.fillStyle = p.color ?? '#fff'; c.fillRect(0, 0, W, H); }
  } else if (type === 'shade') {
    const top = p.top ?? 0.18, bot = p.bot ?? 0.62, rgb = p.rgb ?? '0,0,0';
    const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, `rgba(${rgb},${top})`); gr.addColorStop(0.45, `rgba(${rgb},0)`); gr.addColorStop(1, `rgba(${rgb},${bot})`);
    c.globalAlpha = 1; c.fillStyle = gr; c.fillRect(0, 0, W, H);
  } else if (type === 'shapes') {
    // משולשים ועיגולים מתאר שמתפזרים מנקודה בקצב
    const cols: string[] = p.colors ?? T.palette; const bursts: number[] = p.bursts ?? [0];
    const items = parts(p.seed ?? 31, p.n ?? 26);
    c.lineWidth = Math.max(1.5, S * 0.0035);
    for (const b of bursts) {
      const tt = g - b; if (tt < 0 || tt > 2.4) continue;
      items.forEach((q, i) => {
        const ang = q.x * 6.283, v = (0.12 + q.r * 0.34) * S * (1 - Math.exp(-tt * 2.6)), x = W * (p.ox ?? 0.5) + Math.cos(ang) * v, y = H * (p.oy ?? 0.5) + Math.sin(ang) * v;
        c.save(); c.translate(x, y); c.rotate(tt * (1 + q.sp) + q.ph); c.globalAlpha = Math.max(0, fade) * clamp(1 - tt / 2.4) * (p.a ?? 0.9); c.strokeStyle = cols[i % cols.length];
        const r = S * (0.008 + q.k * 0.012); c.beginPath();
        if (i % 3 === 0) c.arc(0, 0, r, 0, 6.3); else { c.moveTo(0, -r); c.lineTo(r * 0.9, r * 0.7); c.lineTo(-r * 0.9, r * 0.7); c.closePath(); }
        c.stroke(); c.restore();
      });
    }
  } else if (type === 'tint') {
    c.globalAlpha = p.a ?? 0.12; c.fillStyle = p.color ?? '#c58a52'; c.fillRect(0, 0, W, H);
  }
  c.restore();
}

// ---------- סצנות תמונה ----------
function kbOf(p: any, u: number) {
  const k = p.kb ?? { z0: 1, z1: 1.1, x0: 0, x1: 0, y0: 0, y1: 0 };
  return { z: lerp(k.z0 ?? 1, k.z1 ?? 1.1, u), x: lerp(k.x0 ?? 0, k.x1 ?? 0, u), y: lerp(k.y0 ?? 0, k.y1 ?? 0, u) };
}
const imgOf = (A: Assets, i: number) => A.imgs[((i % A.imgs.length) + A.imgs.length) % A.imgs.length];

function drawCover(c: C, W: number, H: number, u: number, p: any, A: Assets) {
  const kb = kbOf(p, u);
  c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
  cover(c, imgOf(A, p.i), 0, 0, W, H, kb.z, kb.x, kb.y);
  if (p.tint) { c.globalAlpha = p.tint.a; c.fillStyle = p.tint.color; c.fillRect(0, 0, W, H); }
  c.restore();
}

function drawBlurCard(c: C, W: number, H: number, l: number, u: number, p: any, A: Assets, T: Theme) {
  const img = imgOf(A, p.i), S = Math.min(W, H);
  c.save(); c.imageSmoothingQuality = 'high';
  const bg = frosted(img, W, H); const z = 1.15 + 0.06 * u;
  c.drawImage(bg, -W * (z - 1) / 2, -H * (z - 1) / 2, W * z, H * z);
  c.fillStyle = (T.dark ? '#00000055' : '#ffffff40'); c.fillRect(0, 0, W, H);
  const ar = clamp(img.width / img.height, 0.7, 1.4);
  let cw = Math.min(W * 0.8, H * 0.6 * ar), ch = cw / ar;
  if (W > H) { ch = H * 0.78; cw = ch * ar; }
  const fl = Math.sin(l * 0.9) * S * 0.006, sc = 1 + 0.05 * u;
  const cx = W / 2, cy = H * (p.cy ?? 0.5) + fl;
  c.translate(cx, cy); c.scale(sc, sc);
  c.shadowColor = 'rgba(40,20,30,.35)'; c.shadowBlur = S * 0.06; c.shadowOffsetY = S * 0.02;
  rr(c, -cw / 2, -ch / 2, cw, ch, S * 0.035); c.fillStyle = '#fff'; c.fill(); c.shadowColor = 'transparent';
  rr(c, -cw / 2, -ch / 2, cw, ch, S * 0.035); c.clip();
  cover(c, img, -cw / 2, -ch / 2, cw, ch, 1.02 + 0.07 * u, lerp(-0.2, 0.2, u), 0);
  c.restore();
}

function drawArch(c: C, W: number, H: number, l: number, u: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H);
  const h = W > H ? H * 0.78 : H * (p.h ?? 0.56);
  const w = Math.min(h * 0.74, W * 0.82);
  const cx = W / 2, cy = H * (p.cy ?? 0.5) + Math.sin(l * 0.8) * S * 0.005;
  const x = cx - w / 2, y = cy - h / 2;
  const kb = kbOf(p, u);
  c.save();
  c.shadowColor = 'rgba(80,50,40,.25)'; c.shadowBlur = S * 0.05; c.shadowOffsetY = S * 0.015;
  archPath(c, x, y, w, h); c.fillStyle = '#fff'; c.fill(); c.shadowColor = 'transparent';
  c.save(); archPath(c, x + S * 0.012, y + S * 0.012, w - S * 0.024, h - S * 0.024); c.clip();
  cover(c, imgOf(A, p.i), x, y, w, h, kb.z, kb.x, kb.y); c.restore();
  c.strokeStyle = p.outline ?? T.accent; c.lineWidth = S * 0.004;
  archPath(c, x - S * 0.018, y - S * 0.018, w + S * 0.036, h + S * 0.036); c.stroke();
  c.restore();
}

const polCache = new WeakMap<object, { key: string; cv: HTMLCanvasElement }>();
function polaroidSprite(p: any, A: Assets, T: Theme, S: number) {
  const key = `${S}|${p.i}|${p.caption}|${p.size}`;
  const hit = polCache.get(p);
  if (hit && hit.key === key) return hit.cv;
  const w = S * (p.size ?? 0.62), h = w * 1.16, pad = S * 0.09;
  const cv = document.createElement('canvas'); cv.width = Math.ceil(w + pad * 2); cv.height = Math.ceil(h + pad * 2);
  const c = cv.getContext('2d')!; c.translate(cv.width / 2, cv.height / 2);
  c.shadowColor = 'rgba(30,15,5,.38)'; c.shadowBlur = S * 0.04; c.shadowOffsetY = S * 0.018;
  c.fillStyle = '#FBF8F2'; c.fillRect(-w / 2, -h / 2, w, h); c.shadowColor = 'transparent';
  const m = w * 0.06;
  c.save(); c.beginPath(); c.rect(-w / 2 + m, -h / 2 + m, w - 2 * m, w - 2 * m); c.clip();
  cover(c, imgOf(A, p.i), -w / 2 + m, -h / 2 + m, w - 2 * m, w - 2 * m, 1.04, 0, 0); c.restore();
  if (p.caption) {
    const fam = famOf(T, p.font ?? 'he'); setFont(c, 'normal', 400, w * 0.1, fam); c.fillStyle = '#4a3a30'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.direction = isHeb(p.caption) ? 'rtl' : 'ltr'; c.fillText(p.caption, 0, h / 2 - (h - w) / 2 + m * 0.2, w - 2 * m);
  }
  if (p.tape !== false) { c.fillStyle = 'rgba(235,215,170,.8)'; c.save(); c.translate(0, -h / 2); c.rotate(-0.06); c.fillRect(-w * 0.14, -w * 0.035, w * 0.28, w * 0.075); c.restore(); }
  polCache.set(p, { key, cv });
  return cv;
}

function drawPolaroid(c: C, W: number, H: number, l: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H);
  const k = clamp(l / 0.75), e = eOB(k);
  const sp = polaroidSprite(p, A, T, S);
  const x = W * (p.x ?? 0.5), y = H * (p.y ?? 0.5);
  const from = p.from ?? 'top';
  const ox = from === 'left' ? -W * 0.9 : from === 'right' ? W * 0.9 : 0, oy = from === 'top' ? -H * 0.9 : from === 'bottom' ? H * 0.9 : 0;
  c.save();
  c.translate(x + ox * (1 - e), y + oy * (1 - e));
  c.rotate(((p.rot ?? 0) + (1 - e) * 14) * Math.PI / 180);
  c.globalAlpha = clamp(k * 4);
  c.drawImage(sp, -sp.width / 2, -sp.height / 2);
  c.restore();
}

function drawCard(c: C, W: number, H: number, l: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H);
  const k = clamp(l / 0.7), e = eOB(k);
  const h = (W > H ? H * 0.74 : H * (p.h ?? 0.56)), w = Math.min(h * (p.ar ?? 0.78), W * 0.84);
  const dir = p.from ?? 'left';
  const ox = dir === 'left' ? -W : dir === 'right' ? W : 0, oy = dir === 'bottom' ? H : 0;
  c.save();
  c.translate(W / 2 + ox * (1 - e), H * (p.cy ?? 0.5) + oy * (1 - e));
  c.rotate(((p.rot ?? 0) + (1 - e) * (dir === 'left' ? -10 : 10)) * Math.PI / 180);
  c.shadowColor = 'rgba(60,30,20,.3)'; c.shadowBlur = S * 0.05; c.shadowOffsetY = S * 0.02;
  rr(c, -w / 2, -h / 2, w, h, S * 0.04); c.fillStyle = p.border ?? '#fff'; c.fill(); c.shadowColor = 'transparent';
  const m = S * 0.016;
  c.save(); rr(c, -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, S * 0.03); c.clip();
  const kb = kbOf(p, clamp(l / (p.dur ?? 3))); cover(c, imgOf(A, p.i), -w / 2, -h / 2, w, h, kb.z, kb.x, kb.y); c.restore();
  if (p.caption) {
    const fam = famOf(T, p.font ?? 'he'); const px = S * 0.055; setFont(c, 'normal', 600, px, fam);
    c.direction = isHeb(p.caption) ? 'rtl' : 'ltr'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const tw = c.measureText(p.caption).width + px * 1.4;
    rr(c, -tw / 2, h / 2 - px * 2.2, tw, px * 1.6, px * 0.8); c.fillStyle = p.pill ?? T.accent; c.fill(); c.fillStyle = p.pillInk ?? '#fff'; c.fillText(p.caption, 0, h / 2 - px * 1.4);
  }
  c.restore();
}

function drawGrid(c: C, W: number, H: number, l: number, u: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H);
  const mg = S * (p.margin ?? 0.05), gap = S * (p.gap ?? 0.018);
  const ax = mg, ay = H * (p.top ?? 0.1), aw = W - 2 * mg, ah = H * (p.height ?? 0.8);
  const cols = p.cols, rows = p.rows;
  const cw = (aw - gap * (cols - 1)) / cols, ch = (ah - gap * (rows - 1)) / rows;
  for (const it of p.items) {
    const k = clamp((l - it.t) / 0.5); if (k <= 0) continue;
    const x = ax + it.c * (cw + gap), y = ay + it.r * (ch + gap), w = cw * (it.cs ?? 1) + gap * ((it.cs ?? 1) - 1), h = ch * (it.rs ?? 1) + gap * ((it.rs ?? 1) - 1);
    const s = lerp(0.2, 1, eOB(k));
    c.save(); c.translate(x + w / 2, y + h / 2); c.scale(s, s); c.globalAlpha = clamp(k * 3);
    c.shadowColor = 'rgba(60,30,20,.22)'; c.shadowBlur = S * 0.025; c.shadowOffsetY = S * 0.008;
    rr(c, -w / 2, -h / 2, w, h, S * 0.025); c.fillStyle = it.text ? (it.fill ?? T.accent) : '#fff'; c.fill(); c.shadowColor = 'transparent';
    c.save(); rr(c, -w / 2, -h / 2, w, h, S * 0.025); c.clip();
    if (it.text) {
      c.fillStyle = it.ink ?? '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; setFont(c, 'normal', 700, Math.min(w, h) * 0.3, famOf(T, 'he'));
      c.direction = isHeb(it.text) ? 'rtl' : 'ltr'; c.fillText(it.text, 0, 0, w * 0.9);
    } else cover(c, imgOf(A, it.i), -w / 2, -h / 2, w, h, 1.06 + 0.08 * u, Math.sin(it.t) * 0.3, Math.cos(it.t) * 0.2);
    c.restore(); c.restore();
  }
}

function drawFilmStrip(c: C, W: number, H: number, l: number, p: any, A: Assets) {
  const S = Math.min(W, H);
  const cols: { x: number; dir: number }[] = p.cols;
  const fw = (p.fw ?? 0.5) * S, fh = fw * 1.06, step = fh * 1.14;
  c.save();
  c.translate(W / 2, H / 2); c.rotate((p.tilt ?? 0) * Math.PI / 180); c.translate(-W / 2, -H / 2);
  cols.forEach((col, ci) => {
    const cx = col.x * W, bw = fw * 1.26;
    c.fillStyle = '#0d0a08'; c.fillRect(cx - bw / 2, -H, bw, H * 3);
    const off = (l * (p.speed ?? 0.4) * step * col.dir) % (step * 6);
    for (let k = -8; k < 14; k++) {
      const y = k * step + off - step * (col.dir > 0 ? 0 : 0) + H * 0.1;
      if (y < -step * 2 || y > H + step) continue;
      const idx = (((k - Math.floor(off / step) * 0) % 99) + 99) + ci * 3;
      c.fillStyle = '#e9dcc4';
      for (const sx of [-1, 1]) for (let s = 0; s < 3; s++) { const hx = cx + sx * bw * 0.43, hy = y + (s + 0.5) * (step / 3); rr(c, hx - fw * 0.035, hy - fw * 0.045, fw * 0.07, fw * 0.09, fw * 0.015); c.fill(); }
      c.save(); c.beginPath(); c.rect(cx - fw / 2, y, fw, fh); c.clip();
      cover(c, imgOf(A, Math.abs(Math.round(((y - off) / step))) + idx), cx - fw / 2, y, fw, fh, 1.05, 0, 0); c.restore();
    }
  });
  c.restore();
  if (p.sepia) { c.save(); c.globalCompositeOperation = 'multiply'; c.fillStyle = p.sepia; c.fillRect(0, 0, W, H); c.restore(); }
}

function drawSplit(c: C, W: number, H: number, l: number, u: number, p: any, A: Assets) {
  const n = p.items.length, bw = W / n, gap = Math.min(W, H) * 0.006;
  p.items.forEach((it: any, k: number) => {
    const e = eO(clamp((l - k * 0.12) / 0.5));
    const oy = (it.dir ?? 1) * H * (1 - e);
    c.save(); c.beginPath(); c.rect(k * bw + gap / 2, 0, bw - gap, H); c.clip(); c.translate(0, oy);
    cover(c, imgOf(A, it.i), k * bw, 0, bw, H, 1.1 + 0.1 * u, lerp(-0.3, 0.3, u) * (k % 2 ? -1 : 1), 0); c.restore();
  });
}

function drawBeat(c: C, W: number, H: number, l: number, p: any, A: Assets) {
  const cuts: number[] = p.cuts;
  let k = 0; for (let i = 0; i < cuts.length; i++) if (l >= cuts[i]) k = i;
  const since = l - cuts[k];
  const z = 1 + (p.zoom ?? 0.14) * Math.exp(-since * 7) + 0.03 * (since / 0.5);
  c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
  cover(c, imgOf(A, p.photos[k % p.photos.length]), 0, 0, W, H, z, (k % 3 - 1) * 0.3, 0);
  if (p.flash !== false) { c.globalAlpha = Math.exp(-since * 14) * 0.55; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); }
  c.restore();
}

function drawWall(c: C, W: number, H: number, l: number, d: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H);
  const z = 1 + 0.05 * (l / d);
  c.save(); c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-W / 2, -H / 2);
  p.frames.forEach((f: any) => {
    const k = clamp((l - f.t) / 1.1); if (k <= 0) return;
    const x = f.x * W, y = f.y * H, w = f.w * W, h = f.h * H, edge = S * 0.012;
    const per = 2 * (w + h);
    c.save();
    c.strokeStyle = p.frame ?? T.accent; c.lineWidth = S * 0.004; c.setLineDash([per, per]); c.lineDashOffset = per * (1 - clamp(k * 1.6));
    c.strokeRect(x, y, w, h); c.setLineDash([]);
    const pk = clamp((k - 0.4) / 0.6);
    c.globalAlpha = eO(pk);
    c.shadowColor = 'rgba(60,40,20,.22)'; c.shadowBlur = S * 0.03; c.shadowOffsetY = S * 0.01;
    c.fillStyle = '#fff'; c.fillRect(x + edge * 0.3, y + edge * 0.3, w - edge * 0.6, h - edge * 0.6); c.shadowColor = 'transparent';
    c.beginPath(); c.rect(x + edge, y + edge, w - 2 * edge, h - 2 * edge); c.clip();
    const seq: { t: number; i: number }[] = [{ t: f.t, i: f.i }, ...(f.swaps ?? [])];
    let cur = 0; for (let q = 0; q < seq.length; q++) if (l >= seq[q].t) cur = q;
    const ix = x + edge, iy = y + edge, iw = w - 2 * edge, ih = h - 2 * edge;
    if (cur > 0) { const fk = clamp((l - seq[cur].t) / 0.9); cover(c, imgOf(A, seq[cur - 1].i), ix, iy, iw, ih, 1.04 + 0.05 * pk, 0, 0); c.globalAlpha *= eIO(fk); }
    cover(c, imgOf(A, seq[cur].i), ix, iy, iw, ih, 1.04 + 0.05 * pk, 0, 0);
    c.restore();
  });
  c.restore();
}

function drawBadge(c: C, W: number, H: number, l: number, d: number, p: any, T: Theme) {
  const S = Math.min(W, H);
  const k = clamp(l / 0.7), e = eOB(k), out = clamp((d - l) / 0.5);
  const r = S * (p.r ?? 0.2);
  c.save(); c.translate(W * (p.x ?? 0.5), H * (p.y ?? 0.45)); c.scale(e * (0.9 + 0.1 * out), e * (0.9 + 0.1 * out)); c.globalAlpha = clamp(k * 3) * out;
  c.shadowColor = 'rgba(60,30,10,.28)'; c.shadowBlur = S * 0.05; c.shadowOffsetY = S * 0.02;
  c.fillStyle = p.fill ?? T.accent; c.beginPath(); c.arc(0, 0, r, 0, 6.3); c.fill(); c.shadowColor = 'transparent';
  c.strokeStyle = p.ring ?? '#fff'; c.lineWidth = S * 0.006; c.beginPath(); c.arc(0, 0, r * 0.88, 0, 6.3); c.stroke();
  c.fillStyle = p.ink ?? '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; setFont(c, 'normal', p.weight ?? 400, r * (String(p.text).length > 1 ? 1.0 : 1.35), famOf(T, p.font ?? 'he'));
  c.direction = 'ltr'; c.fillText(String(p.text), 0, r * 0.06);
  c.restore();
}

function drawLogo(c: C, W: number, H: number, l: number, d: number, p: any, A: Assets) {
  const S = Math.min(W, H);
  const bg = p.bg ?? '#F7F3EE', ink = p.ink ?? '#4A3228';
  if (bg !== 'none') { c.fillStyle = bg; c.fillRect(0, 0, W, H); }
  if (p.mark) {
    // סימן קשת שנצבע בקו זוהר מעל השם
    const mk = clamp(l / 1.1), aw = S * 0.1, ah = S * 0.12, ax = W / 2 - aw / 2, ay = H * 0.43 - S * 0.2;
    c.save(); const gr = c.createLinearGradient(ax, ay, ax + aw, ay + ah); gr.addColorStop(0, p.mark[0]); gr.addColorStop(1, p.mark[1]);
    c.strokeStyle = gr; c.lineWidth = S * 0.012; c.lineCap = 'round'; if (p.markGlow) { c.shadowColor = p.mark[1]; c.shadowBlur = S * 0.04; }
    const per = Math.PI * aw / 2 + ah * 2; c.setLineDash([per * eIO(mk), per]); archPath(c, ax, ay, aw, ah); c.stroke(); c.restore();
  }
  const wk = eIO(clamp((l - 0.3) / 1.1)), pk = eO(clamp((l - 1.5) / 0.9));
  c.save();
  if (A.logo) {
    const lw = Math.min(W * 0.62, S * 0.7), lh = lw * (A.logo.height / A.logo.width);
    c.beginPath(); c.rect(W / 2 - lw / 2, H * 0.43 - lh / 2, lw * wk, lh * 1.2); c.clip();
    c.drawImage(A.logo, W / 2 - lw / 2, H * 0.43 - lh / 2, lw, lh);
    c.restore(); c.save();
  } else {
    const txt = (A.brand || 'MICHAL SIBONI').toUpperCase();
    let px = S * 0.085; (c as any).letterSpacing = `${px * 0.16}px`; setFont(c, 'normal', 500, px, 'Montserrat');
    const mw = Math.min(W * 0.86, S * 1.0); let w = c.measureText(txt).width; if (w > mw) { px *= mw / w; (c as any).letterSpacing = `${px * 0.16}px`; setFont(c, 'normal', 500, px, 'Montserrat'); w = c.measureText(txt).width; }
    c.fillStyle = ink; c.direction = 'ltr'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.beginPath(); c.rect(W / 2 - w / 2 - px * 0.1, H * 0.43 - px, (w + px * 0.2) * wk, px * 2); c.clip();
    c.fillText(txt, W / 2 - w / 2, H * 0.43);
    c.restore(); c.save(); (c as any).letterSpacing = '0px';
  }
  if (A.phone) {
    c.globalAlpha = pk; c.fillStyle = ink; c.direction = 'ltr'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const px = S * 0.036; (c as any).letterSpacing = `${px * 0.12}px`; setFont(c, 'normal', 300, px, 'Montserrat'); c.fillText(A.phone, W / 2, H * 0.43 + S * 0.12 + (1 - pk) * S * 0.01);
    (c as any).letterSpacing = '0px';
  }
  c.restore();
  if (p.line !== false) { c.save(); c.strokeStyle = ink; c.globalAlpha = 0.35 * pk; c.lineWidth = 1.5; const lw = S * 0.12 * pk; c.beginPath(); c.moveTo(W / 2 - lw, H * 0.43 + S * 0.075); c.lineTo(W / 2 + lw, H * 0.43 + S * 0.075); c.stroke(); c.restore(); }
}

// ---------- סצנות קינטיות ----------
const two = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

/** מסך מצלמה: סוגריים בפינות, REC מהבהב, שעון זמן, 4K 30 וסוללה */
function drawRec(c: C, W: number, H: number, l: number, d: number, g: number, p: any) {
  const S = Math.min(W, H), m = S * 0.055, ln = S * 0.058, col = p.color ?? '#ffffff';
  const fade = Math.max(0, Math.min(1, l / 0.25, (d - l) / 0.25));
  c.save(); c.globalAlpha = fade; c.strokeStyle = col; c.fillStyle = col; c.lineWidth = Math.max(2, S * 0.0038);
  const corners: [number, number, number, number][] = [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]];
  for (const [x, y, sx, sy] of corners) { c.beginPath(); c.moveTo(x + sx * ln, y); c.lineTo(x, y); c.lineTo(x, y + sy * ln); c.stroke(); }
  const fs = S * 0.0225; c.font = `700 ${Math.round(fs)}px "Montserrat", "Heebo", sans-serif`; c.textBaseline = 'middle'; c.direction = 'ltr'; (c as any).letterSpacing = `${fs * 0.05}px`;
  const ty = m + ln * 0.62;
  if (Math.floor(g * 2) % 2 === 0) { c.fillStyle = '#ff3b30'; c.beginPath(); c.arc(m + ln * 0.5, ty, fs * 0.34, 0, 6.3); c.fill(); }
  c.fillStyle = col; c.textAlign = 'left'; c.fillText('REC', m + ln * 0.5 + fs * 0.85, ty);
  const tc = (p.tc0 ?? 0) + l; c.textAlign = 'right'; c.fillText(`00:00:${two(tc % 60)}:${two((tc % 1) * 30)}`, W - m - ln * 0.35, ty);
  c.textAlign = 'left'; c.fillText(p.res ?? '4K 30', m + ln * 0.35, H - m - ln * 0.5);
  const bw = S * 0.045, bh = S * 0.021, bx = W - m - ln * 0.35 - bw, by = H - m - ln * 0.5;
  c.lineWidth = Math.max(1.5, S * 0.0028); rr(c, bx, by - bh / 2, bw, bh, bh * 0.25); c.stroke(); c.fillRect(bx + bw * 0.06, by - bh * 0.34, bw * 0.78, bh * 0.68); c.fillRect(bx + bw + 1, by - bh * 0.18, bw * 0.05, bh * 0.36);
  c.restore();
}

/** כרטיסי תמונה צפים בפינות מעוגלות, על רקע מטושטש מהתמונה עצמה */
function drawCards(c: C, W: number, H: number, l: number, d: number, g: number, p: any, A: Assets) {
  const S = Math.min(W, H);
  if (p.back !== false) {
    const bg = frosted(imgOf(A, p.bi ?? p.items[0].i), W, H); const z = 1.25;
    c.drawImage(bg, -W * (z - 1) / 2, -H * (z - 1) / 2, W * z, H * z); c.fillStyle = p.shade ?? 'rgba(18,8,24,.6)'; c.fillRect(0, 0, W, H);
  }
  for (const it of p.items) {
    const k = clamp((l - it.t) / 0.75); if (k <= 0) continue;
    const e = eOB(k), w = it.w * W, h = it.h * H, drift = Math.sin(g * 0.7 + it.t * 2.3) * S * 0.012;
    c.save(); c.translate(it.x * W + (1 - eO(k)) * (it.dx ?? 0) * W, it.y * H + drift + (1 - eO(k)) * H * 0.22); c.rotate(((it.rot ?? 0) + (1 - e) * 7) * Math.PI / 180);
    const sc = lerp(0.78, 1, e) * (1 + 0.04 * (l / Math.max(1, d))); c.scale(sc, sc); c.globalAlpha = clamp(k * 3);
    c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = S * 0.045; c.shadowOffsetY = S * 0.016; rr(c, -w / 2, -h / 2, w, h, S * 0.03); c.fillStyle = '#222'; c.fill(); c.shadowColor = 'transparent';
    c.save(); rr(c, -w / 2, -h / 2, w, h, S * 0.03); c.clip(); cover(c, imgOf(A, it.i), -w / 2, -h / 2, w, h, 1.06 + 0.06 * (l / Math.max(1, d)), Math.sin(it.t) * 0.3, 0); c.restore();
    c.restore();
  }
}

/** תמונה בגוון כפול (שני צבעים) בתוך מלבן, בכניסה מתרחבת */
function drawDuo(c: C, W: number, H: number, l: number, d: number, p: any, A: Assets) {
  const S = Math.min(W, H), r = p.rect ?? { x: 0.14, y: 0.12, w: 0.72, h: 0.52 };
  if (p.bg) { c.fillStyle = p.bg; c.fillRect(0, 0, W, H); }
  const k = clamp(l / 0.6), e = eOB(k), w = r.w * W * lerp(0.86, 1, e), h = r.h * H * lerp(0.86, 1, e), x = r.x * W + (r.w * W - w) / 2, y = r.y * H + (r.h * H - h) / 2;
  c.save(); c.globalAlpha = clamp(k * 3); c.beginPath(); c.rect(x, y, w, h); c.clip();
  if (p.mono !== false) { try { c.filter = 'grayscale(1) contrast(1.08) brightness(1.1)'; } catch { /* ללא תמיכה */ } }
  cover(c, imgOf(A, p.i), x, y, w, h, 1.05 + 0.08 * (l / Math.max(1, d)), 0, 0); c.filter = 'none';
  if (p.mono !== false) { c.globalCompositeOperation = 'multiply'; c.fillStyle = p.c1 ?? '#6a1b9a'; c.fillRect(x, y, w, h); c.globalCompositeOperation = 'screen'; c.globalAlpha *= 0.3; c.fillStyle = p.c2 ?? '#ff5fa2'; c.fillRect(x, y, w, h); }
  c.restore(); void S;
}

/** כפתור מתאר עם כיתוב ופס זוהר שנע בקצה, כמו בסרטון ההשראה */
function drawBtn(c: C, W: number, H: number, l: number, d: number, g: number, p: any, T: Theme) {
  const S = Math.min(W, H), cx = W * 0.5, cy = H * (p.y ?? 0.5), bw = W * 0.62, bh = S * 0.105, col = p.color ?? '#fff';
  const k = eIO(clamp(l / 0.7)), vis = Math.min(1, clamp(l / 0.25), clamp((d - l) / 0.3));
  c.save(); c.globalAlpha = vis; c.textAlign = 'center'; c.textBaseline = 'middle';
  if (p.small) { setFont(c, 'normal', 400, S * 0.04, famOf(T, 'he')); c.fillStyle = p.smallColor ?? 'rgba(255,255,255,.75)'; c.direction = isHeb(p.small) ? 'rtl' : 'ltr'; c.globalAlpha = vis * clamp(l / 0.4); c.fillText(p.small, cx, cy - bh * 1.05 + (1 - k) * S * 0.02); c.globalAlpha = vis; }
  const per = 2 * (bw + bh); c.strokeStyle = col; c.lineWidth = Math.max(2, S * 0.0035); c.setLineDash([per * k, per]); c.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh); c.setLineDash([]);
  c.globalAlpha = vis * clamp((l - 0.4) / 0.3); setFont(c, 'normal', 800, S * 0.05, famOf(T, p.font ?? 'he')); c.fillStyle = col; c.direction = isHeb(p.text) ? 'rtl' : 'ltr'; c.fillText(p.text, cx, cy + S * 0.003);
  const bx = lerp(cx - bw / 2 + bw * 0.04, cx + bw / 2 - bw * 0.04, 0.5 + 0.5 * Math.sin(g * 2.4)), gr = c.createLinearGradient(0, cy - bh / 2, 0, cy + bh / 2);
  gr.addColorStop(0, (p.bar ?? '#c04bff') + '00'); gr.addColorStop(0.5, p.bar ?? '#c04bff'); gr.addColorStop(1, (p.bar ?? '#c04bff') + '00');
  c.globalAlpha = vis * clamp((l - 0.6) / 0.3); c.fillStyle = gr; c.fillRect(bx - S * 0.003, cy - bh * 0.46, S * 0.006, bh * 0.92);
  c.restore();
}


// ---------- סצנות אינסטגרם: האצה, תריס, מנהרה, קליידוסקופ ----------
const hex = (c: string, a: number) => { const m = /^#?([0-9a-f]{6})$/i.exec(c); if (!m) return c; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

/** מונטאז' מואץ של תמונות עם שעון דוהר ומונה זמן: "הם גדלים כל כך מהר" */
function drawRamp(c: C, W: number, H: number, l: number, d: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H), times = rampTimes(p.dur ?? d, p.p0 ?? 1, p.p1 ?? 0.075), last = times.length - 1;
  let k = 0; for (let i = 0; i < times.length; i++) if (l >= times[i]) k = i; else break;
  const per = (times[k + 1] ?? (p.dur ?? d)) - times[k], since = l - times[k], u = clamp(l / (p.dur ?? d)), ph = clamp(since / Math.max(0.03, per));
  const shake = Math.exp(-since * 16) * S * 0.014 * (0.4 + u), r = rng(k * 31 + 7);
  c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
  c.translate((r() - 0.5) * shake * 2, (r() - 0.5) * shake * 2);
  const zoom = 1.02 + 0.1 * (1 - ph) + 0.05 * u;
  if (u > 0.35) { try { c.filter = `blur(${(S * 0.0035 * u * (1 - ph)).toFixed(1)}px)`; } catch { /* ללא תמיכה */ } }
  cover(c, imgOf(A, last - k), -S * 0.02, -S * 0.02, W + S * 0.04, H + S * 0.04, zoom, ((k % 5) - 2) * 0.18, 0);
  c.filter = 'none';
  // צבע נשטף ככל שהזמן דוהר
  if (u > 0.5) { c.globalAlpha = (u - 0.5) * 0.5 * 0.9; c.fillStyle = '#14101c'; c.fillRect(-S, -S, W + 2 * S, H + 2 * S); c.globalAlpha = 1; }
  // הבזק בכל חיתוך + פיצול צבע
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = Math.exp(-since * 20) * (0.1 + 0.14 * u); c.fillStyle = p.flash ?? '#ffffff'; c.fillRect(-S, -S, W + 2 * S, H + 2 * S);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  c.restore();
  // קווי מהירות
  const sp = rng(11);
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  const n = Math.round(34 * u * u);
  for (let i = 0; i < n; i++) { const a = sp() * 6.2832, rr0 = S * (0.18 + sp() * 0.2), len = S * (0.12 + sp() * 0.5) * (0.4 + u), ph2 = (l * (1.5 + sp() * 3) + sp()) % 1; const x0 = W / 2 + Math.cos(a) * (rr0 + ph2 * S * 0.9), y0 = H / 2 + Math.sin(a) * (rr0 + ph2 * S * 0.9); c.strokeStyle = `rgba(255,255,255,${0.1 + 0.25 * u})`; c.lineWidth = S * 0.0035; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len); c.stroke(); }
  c.restore();
  // שעון
  const cx = W / 2, cy = H * (p.cy ?? 0.4), rad = S * 0.22, vis = clamp(l / 0.5);
  c.save(); c.globalAlpha = vis * 0.95; c.translate(cx, cy);
  c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = S * 0.05;
  c.strokeStyle = '#fff'; c.lineWidth = S * 0.006; c.beginPath(); c.arc(0, 0, rad, 0, 6.2832); c.stroke();
  c.shadowBlur = 0;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.lineWidth = S * (i % 3 === 0 ? 0.006 : 0.003); c.beginPath(); c.moveTo(Math.sin(a) * rad * 0.86, -Math.cos(a) * rad * 0.86); c.lineTo(Math.sin(a) * rad * 0.97, -Math.cos(a) * rad * 0.97); c.stroke(); }
  const ang = (k + ph * 0.9) * 0.5 + l * 0.3, hour = ang / 12;
  c.lineCap = 'round'; c.strokeStyle = '#fff'; c.lineWidth = S * 0.009; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(hour) * rad * 0.5, -Math.cos(hour) * rad * 0.5); c.stroke();
  c.lineWidth = S * 0.006; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(ang) * rad * 0.8, -Math.cos(ang) * rad * 0.8); c.stroke();
  c.strokeStyle = p.accent ?? T.accent; c.lineWidth = S * 0.003; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(ang * 6) * rad * 0.92, -Math.cos(ang * 6) * rad * 0.92); c.stroke();
  c.fillStyle = p.accent ?? T.accent; c.beginPath(); c.arc(0, 0, S * 0.011, 0, 6.2832); c.fill();
  c.restore();
  // מונה זמן גדול למטה
  const labels: string[] = p.labels ?? [];
  if (labels.length) {
    const li = Math.min(labels.length - 1, Math.floor(u * labels.length)), lt = (u * labels.length) % 1, txt = labels[li];
    const sl = eO(clamp(lt / 0.16));
    c.save(); c.globalAlpha = clamp(vis * 1.5) * (lt > 0.88 ? 1 - (lt - 0.88) / 0.12 : 1); c.translate(W / 2, H * 0.8); c.scale(lerp(1.5, 1, sl), lerp(1.5, 1, sl));
    setFont(c, 'normal', 800, S * 0.11, famOf(T, 'he')); c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = isHeb(txt) ? 'rtl' : 'ltr';
    c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = S * 0.03; c.fillStyle = '#fff'; c.fillText(txt, 0, 0);
    c.restore();
  }
  // שורת מסגרת עליונה: זמן שחולף
  c.save(); c.globalAlpha = vis * 0.9; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'ltr';
  setFont(c, 'normal', 500, S * 0.032, 'Montserrat'); (c as any).letterSpacing = `${S * 0.006}px`;
  const secs = Math.floor(l * (6 + 40 * u * u)); c.fillText(`${two(secs / 60)}:${two(secs % 60)}:${two((l * 100) % 100)}`, W / 2, H * 0.07); (c as any).letterSpacing = '0px';
  c.restore();
}

/** תריס מצלמה: הקפאה בשחור-לבן, קליק, ופתיחה שבה הצבע חוזר לאט */
function drawShutter(c: C, W: number, H: number, l: number, d: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H), R = Math.hypot(W, H) / 2 * 1.08;
  const closeEnd = p.closeEnd ?? 0.45, openAt = p.openAt ?? 1.2, openEnd = p.openEnd ?? 2.0, clickAt = p.clickAt ?? 0.95, flood0 = p.flood0 ?? 2.0, flood1 = p.flood1 ?? 3.5;
  const gray = l < flood0 ? 1 : 1 - eIO(clamp((l - flood0) / (flood1 - flood0)));
  const zoom = 1.0 + 0.1 * (1 - clamp(l / d));
  // התמונה
  c.save();
  try { c.filter = `grayscale(${gray.toFixed(3)}) contrast(${(1.05 + 0.08 * gray).toFixed(2)})`; } catch { /* ללא תמיכה */ }
  cover(c, imgOf(A, p.i ?? 0), 0, 0, W, H, zoom, 0, 0);
  c.filter = 'none'; c.restore();
  // איריס: סגירה ופתיחה
  let rad = R;
  if (l < closeEnd) rad = R * (1 - eIO(l / closeEnd));
  else if (l < openAt) rad = 0;
  else if (l < openEnd) rad = R * eO((l - openAt) / (openEnd - openAt));
  const rot = Math.PI / 6 + l * 0.9;
  if (rad < R * 0.999) {
    c.save(); c.beginPath(); c.rect(-2, -2, W + 4, H + 4);
    if (rad > 0.5) { for (let i = 0; i < 6; i++) { const a = rot + (i * Math.PI) / 3, x = W / 2 + Math.cos(a) * rad, y = H / 2 + Math.sin(a) * rad; if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); } c.closePath(); }
    c.fillStyle = '#000'; c.fill('evenodd');
    if (rad > 0.5) { c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = S * 0.0025; for (let i = 0; i < 6; i++) { const a = rot + (i * Math.PI) / 3, x = W / 2 + Math.cos(a) * rad, y = H / 2 + Math.sin(a) * rad, b = a + Math.PI * 0.62; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(b) * R, y + Math.sin(b) * R); c.stroke(); } }
    c.restore();
  }
  // לב דופק בחושך
  if (l > closeEnd - 0.05 && l < openAt + 0.2) {
    const beats: number[] = p.beats ?? [0.55, 0.75, 1.5, 1.7];
    let glow = 0; for (const b of beats) { const x = l - b; if (x >= 0 && x < 0.5) glow = Math.max(glow, Math.exp(-x * 7)); }
    const fadeB = clamp((l - closeEnd + 0.05) / 0.15) * (1 - clamp((l - openAt) / 0.2));
    if (glow > 0.01 && fadeB > 0) {
      const gr = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, S * (0.12 + 0.12 * glow));
      gr.addColorStop(0, `rgba(255,90,120,${0.9 * glow * fadeB})`); gr.addColorStop(1, 'rgba(255,90,120,0)');
      c.save(); c.fillStyle = gr; c.fillRect(0, 0, W, H); c.restore();
    }
  }
  // קליק: הבזק וסמן מסגרת
  const ck = l - clickAt;
  if (ck >= 0 && ck < 0.5) {
    c.save(); c.globalAlpha = Math.exp(-ck * 14) * 0.9; c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    c.globalAlpha = Math.exp(-ck * 7); c.strokeStyle = '#fff'; c.lineWidth = S * 0.004; const m = S * 0.09, L2 = S * 0.07;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]] as const) { c.beginPath(); c.moveTo(x + sx * L2, y); c.lineTo(x, y); c.lineTo(x, y + sy * L2); c.stroke(); }
    c.restore();
  }
  // סימון הקפאה אחרי הפתיחה
  if (l > openEnd - 0.3 && l < flood1 + 0.4) {
    const a = clamp((l - openEnd + 0.3) / 0.4) * (1 - clamp((l - flood1) / 0.4));
    c.save(); c.globalAlpha = a * 0.85; c.strokeStyle = '#fff'; c.lineWidth = S * 0.003; const m = S * 0.09, L2 = S * 0.07;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]] as const) { c.beginPath(); c.moveTo(x + sx * L2, y); c.lineTo(x, y); c.lineTo(x, y + sy * L2); c.stroke(); }
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'ltr'; setFont(c, 'normal', 500, S * 0.03, 'Montserrat'); (c as any).letterSpacing = `${S * 0.008}px`; c.fillText(p.tag ?? 'FREEZE', W / 2, H * 0.095); (c as any).letterSpacing = '0px';
    c.restore();
  }
}

/** מנהרת מסגרות תלת-ממדית: מצלמה שדוהרת קדימה, מילים שעוברות דרכנו, ובסוף פריצה אל התמונה */
function drawTunnel(c: C, W: number, H: number, l: number, d: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H), cx = W / 2, cy = H * 0.5, N = p.n ?? 24, f = W * 0.62, u = clamp(l / d), dz = p.dz ?? 1;
  const v0 = p.v0 ?? 1.1, v1 = p.v1 ?? 7.5, Z = v0 * l + (v1 - v0) * d * Math.pow(u, 3.2) / 3.2, speed = (v0 + (v1 - v0) * Math.pow(u, 2.2)) / v1;
  const beat = p.beat ?? 0.5, sb = l % beat, pulse = Math.exp(-sb * 9);
  const intro = clamp(l / 1.2);
  c.save();
  // רקע: ליבת אור במרכז
  const core = p.core ?? ['#ffffff', '#8b5cf6'];
  const rcore = S * (0.1 + 0.55 * speed * speed + 0.06 * pulse);
  const gr = c.createRadialGradient(cx, cy, 0, cx, cy, rcore);
  gr.addColorStop(0, hex(core[0], 0.95 * intro)); gr.addColorStop(0.35, hex(core[1], 0.55 * intro)); gr.addColorStop(1, hex(core[1], 0));
  c.fillStyle = gr; c.fillRect(0, 0, W, H);
  // מצלמה: גלגול וזום על הפעמה
  const roll = Math.sin(l * 0.55) * 0.22 + (p.spin ?? 0.03) * l * (0.4 + speed);
  c.translate(cx, cy); const z = 1 + 0.035 * pulse * (0.4 + speed); c.scale(z, z); c.rotate(roll); c.translate(-cx, -cy);
  // קווי מהירות
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  const sr = rng(23), ns = Math.round(70 * Math.min(1, speed * 1.3));
  for (let i = 0; i < ns; i++) { const a = sr() * 6.2832, ph = (sr() + l * (0.5 + sr() * 2.2) * (0.35 + speed)) % 1, r0 = S * (0.04 + ph * ph * 0.95), len = S * (0.02 + ph * 0.5 * speed); c.strokeStyle = hex(i % 3 === 0 ? core[1] : '#ffffff', (0.12 + 0.3 * ph) * speed + 0.05); c.lineWidth = S * (0.0015 + ph * 0.004); c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len)); c.stroke(); }
  c.restore();
  // מסגרות
  const fr: { d: number; i: number }[] = [];
  for (let i = 0; i < N; i++) { const dd = (((i * dz - Z) % (N * dz)) + N * dz) % (N * dz) + 0.18; fr.push({ d: dd, i }); }
  fr.sort((a, b) => b.d - a.d);
  const w0 = 0.95, h0 = 1.25, off = p.i0 ?? 0;
  for (const q of fr) {
    const th = q.i * 2.39996 + 0.7, R = 0.92 + 0.28 * Math.sin(q.i * 1.7), sc = f / q.d;
    const vr = 0.8 + 0.4 * ((q.i * 0.618) % 1), px = cx + Math.cos(th) * R * sc, py = cy + Math.sin(th) * R * sc, w = w0 * sc * vr, h = h0 * sc * vr;
    if (w < 3 || w > W * 3.2) continue;
    const fog = clamp(1 - q.d / (N * dz * 0.9)), near = clamp((q.d - 0.18) / 0.5);
    const a = Math.pow(fog, 0.7) * near * intro; if (a <= 0.01) continue;
    c.save(); c.translate(px, py); c.rotate(Math.sin(th * 1.3) * 0.55 + Math.sin(q.i + l * 0.6) * 0.1 + l * 0.02 * (q.i % 2 ? 1 : -1)); c.globalAlpha = a;
    c.fillStyle = '#fff'; rr(c, -w / 2, -h / 2, w, h, w * 0.04); c.fill();
    const m = w * 0.045; c.save(); rr(c, -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, w * 0.02); c.clip();
    cover(c, imgOf(A, off + q.i), -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, 1.05, 0, 0);
    c.fillStyle = hex(core[1], 0.28 * (1 - fog) + 0.0); c.globalCompositeOperation = 'multiply'; c.fillRect(-w / 2, -h / 2, w, h); c.restore();
    c.restore();
  }
  c.restore();
  // הבהוב חם בקצה
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.16 * speed * (0.5 + pulse); const g2 = c.createRadialGradient(cx, cy, S * 0.05, cx, cy, S * 0.9); g2.addColorStop(0, hex(core[1], 0.7)); g2.addColorStop(1, hex(core[1], 0)); c.fillStyle = g2; c.fillRect(0, 0, W, H); c.restore();
  // מילים שעוברות דרכנו: מופיעות מרחוק, נשארות קריאות רגע, ואז חולפות על פנינו
  for (const w of (p.words ?? []) as { text: string; t: number; dur: number; color?: string; grad?: [string, string]; size?: number }[]) {
    const k = clamp((l - w.t) / w.dur); if (k <= 0 || k >= 1) continue;
    const s = k < 0.55 ? 0.04 + 0.96 * Math.pow(k / 0.55, 1.6) : k < 0.8 ? 1 + 0.12 * ((k - 0.55) / 0.25) : 1.12 + 1.6 * Math.pow((k - 0.8) / 0.2, 2.2);
    const al = clamp(k * 8) * (1 - clamp((k - 0.82) / 0.18));
    let px0 = (w.size ?? 0.15) * S; c.save(); c.translate(cx, cy + S * 0.015 * Math.sin(k * 3)); c.scale(s, s); c.globalAlpha = al; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = isHeb(w.text) ? 'rtl' : 'ltr';
    setFont(c, 'normal', 800, px0, famOf(T, 'he')); let tw = c.measureText(w.text).width; if (tw > W * 0.84) { px0 *= (W * 0.84) / tw; setFont(c, 'normal', 800, px0, famOf(T, 'he')); tw = W * 0.84; }
    if (w.grad) { const g = c.createLinearGradient(-tw / 2, 0, tw / 2, 0); g.addColorStop(0, w.grad[0]); g.addColorStop(1, w.grad[1]); c.fillStyle = g; } else c.fillStyle = w.color ?? '#fff';
    const bd = c.createRadialGradient(0, 0, 0, 0, 0, Math.max(tw * 0.62, px0 * 1.2)); bd.addColorStop(0, 'rgba(6,4,20,.62)'); bd.addColorStop(1, 'rgba(6,4,20,0)'); c.fillStyle = bd; c.fillRect(-tw, -px0 * 2.4, tw * 2, px0 * 4.8);
    if (w.grad) { const g = c.createLinearGradient(-tw / 2, 0, tw / 2, 0); g.addColorStop(0, w.grad[0]); g.addColorStop(1, w.grad[1]); c.fillStyle = g; } else c.fillStyle = w.color ?? '#fff';
    c.shadowColor = hex(core[1], 0.9); c.shadowBlur = S * 0.05; c.fillText(w.text, 0, 0); c.restore();
  }
  // פריצה: התמונה הגיבורה גדלה עד שממלאת את המסך
  if (p.breakAt && l > p.breakAt - 1.8) {
    const k = clamp((l - (p.breakAt - 1.8)) / 1.8), e = Math.pow(k, 2.6), w = lerp(0.18 * W, W, e), h = lerp(0.24 * W * 1.1, H, e), rot = (1 - e) * 0.5;
    c.save(); c.translate(cx, cy); c.rotate(rot); c.globalAlpha = clamp(k * 4);
    c.shadowColor = hex(core[1], 0.9); c.shadowBlur = S * 0.08 * (1 - e);
    c.fillStyle = '#fff'; rr(c, -w / 2, -h / 2, w, h, (1 - e) * w * 0.04); c.fill(); c.shadowColor = 'transparent';
    const m = (1 - e) * w * 0.045; rr(c, -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, (1 - e) * w * 0.02); c.clip();
    cover(c, imgOf(A, p.hero ?? 0), -w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m, lerp(1.1, 1.0, e), 0, 0);
    c.restore();
  }
  // כהות בהתחלה
  if (intro < 1) { c.save(); c.globalAlpha = 1 - intro; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.restore(); }
}

/** קליידוסקופ: טריזים מוחזרים של תמונה אחת שמסתובבת, עם תכשיט מרכזי אופציונלי */
function drawKaleido(c: C, W: number, H: number, l: number, d: number, p: any, A: Assets) {
  const S = Math.min(W, H), N = p.segs ?? 8, a = (Math.PI * 2) / N, R = Math.hypot(W, H) / 2 * 1.06, cx = W / 2, cy = H * (p.cy ?? 0.5);
  const beat = p.beat ?? 0.5, pulse = Math.exp(-(l % beat) * 8), sz = R * 1.7 * (p.zoom ?? 1) * (1 + 0.05 * pulse * (p.pulse ?? 1));
  const spin = (p.spin0 ?? 0) + (p.spin ?? 0.3) * l, drift = Math.sin(l * 0.8) * 0.25;
  const img = imgOf(A, p.i ?? 0), fro = frosted(img, 540, 540);
  c.save();
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  c.beginPath(); c.rect(0, 0, W, H); c.clip();
  for (let k = 0; k < N; k++) {
    c.save(); c.translate(cx, cy); c.rotate(k * a + spin * 0.4);
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, -a / 2 - 0.004, a / 2 + 0.004); c.closePath(); c.clip();
    if (k % 2 === 1) c.scale(1, -1);
    c.rotate(spin * 0.6);
    c.drawImage(fro, -R, -R, R * 2, R * 2);
    c.translate(R * (p.ox ?? 0.12), 0);
    cover(c, img, -sz / 2, -sz / 2, sz, sz, 1, drift, Math.cos(l * 0.6) * 0.3);
    c.restore();
  }
  // צבע משתנה
  if (p.hue !== undefined) { c.globalCompositeOperation = 'color'; c.globalAlpha = p.hueA ?? 0.4; c.fillStyle = `hsl(${(p.hue + l * (p.hueSp ?? 40)) % 360},85%,55%)`; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; }
  // זוהר במרכז, קצוות כהים
  const gr = c.createRadialGradient(cx, cy, 0, cx, cy, S * 0.32); gr.addColorStop(0, `rgba(255,255,255,${0.16 + 0.2 * pulse})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.globalCompositeOperation = 'lighter'; c.fillStyle = gr; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over';
  const vg = c.createRadialGradient(cx, cy, S * 0.5, cx, cy, Math.hypot(W, H) * 0.55); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.6)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
  // תכשיט: תמונה אמיתית בעיגול במרכז
  if (p.jewel) {
    const jr = S * lerp(p.jewel.r0 ?? p.jewel.r, p.jewel.r, eO(clamp(l / 0.9))) * (1 + 0.025 * pulse);
    c.save(); c.shadowColor = 'rgba(255,255,255,.8)'; c.shadowBlur = S * 0.06; c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, cy, jr + S * 0.008, 0, 6.2832); c.fill(); c.restore();
    c.save(); c.beginPath(); c.arc(cx, cy, jr, 0, 6.2832); c.clip(); cover(c, imgOf(A, p.jewel.i), cx - jr, cy - jr, jr * 2, jr * 2, 1.15 + 0.05 * (l / Math.max(1, d)), 0, -0.2); c.restore();
    c.save(); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = S * 0.003; c.beginPath(); c.arc(cx, cy, jr + S * 0.03 + S * 0.01 * pulse, 0, 6.2832); c.stroke(); c.restore();
  } else { const jr = S * 0.035; c.save(); c.shadowColor = '#fff'; c.shadowBlur = S * 0.05; c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(cx, cy, jr * (1 + 0.3 * pulse), 0, 6.2832); c.fill(); c.restore(); }
  c.restore();
}


// ---------- "צבעי הסט": הרקע, הזוהר והכיתובים מתאימים את עצמם לצבעים של כל סט תמונות ----------
type Rgb = [number, number, number];
interface Pal { mean: Rgb; dom: Rgb; acc: Rgb; light: number }
const rgbCss = (c: Rgb, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function toHsl([r, g, b]: Rgb): [number, number, number] {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, sat = 0;
  if (mx !== mn) { const d = mx - mn; sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  return [h, sat, l];
}
function fromHsl(h: number, sat: number, l: number): Rgb {
  const f = (n: number) => { const k = (n + h * 12) % 12, a = sat * Math.min(l, 1 - l); return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [f(0), f(8), f(4)];
}
const palCache = new WeakMap<object, Pal>();
/** צבעי תמונה: ממוצע, צבע דומיננטי (משוקלל לפי רוויה) וצבע מבטא (הגוון הרווי ביותר) */
export function paletteOf(img: Img): Pal {
  const hit = palCache.get(img); if (hit) return hit;
  const N = 24, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const x = cv.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data;
  let mr = 0, mg = 0, mb = 0, wr = 0, wg = 0, wb = 0, ws = 0;
  const bk = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]; mr += r; mg += g; mb += b;
    const [h, sat, l] = toHsl([r, g, b]), w = 0.12 + sat * (1 - Math.abs(l - 0.5) * 1.4);
    wr += r * w; wg += g * w; wb += b * w; ws += w;
    const q = sat * sat * (1 - Math.abs(l - 0.5) * 1.6); if (q > 0) { const o = bk[Math.min(11, Math.floor(h * 12))]; o.w += q; o.r += r * q; o.g += g * q; o.b += b * q; }
  }
  const n = d.length / 4, mean: Rgb = [mr / n, mg / n, mb / n], dom: Rgb = [wr / ws, wg / ws, wb / ws];
  const best = bk.reduce((a, o) => (o.w > a.w ? o : a), bk[0]);
  const acc: Rgb = best.w > 0.4 ? [best.r / best.w, best.g / best.w, best.b / best.w] : dom;
  const pal = { mean, dom, acc, light: (0.299 * mean[0] + 0.587 * mean[1] + 0.114 * mean[2]) / 255 };
  palCache.set(img, pal); return pal;
}
interface SetInfo { sid: number[]; pal: Pal[] }
const setCache = new WeakMap<object, SetInfo>();
/** מחלק את התמונות ברצף לסטים לפי קרבת צבע, וצובע כל סט בממוצע של חבריו */
export function setsOf(A: Assets): SetInfo {
  const hit = setCache.get(A); if (hit) return hit;
  const pals = A.imgs.map(paletteOf), sid: number[] = [], groups: number[][] = [];
  const dist = (a: Rgb, b: Rgb) => { const ha = toHsl(a), hb = toHsl(b); let dh = Math.abs(ha[0] - hb[0]); dh = Math.min(dh, 1 - dh); const sat = Math.min(ha[1], hb[1]); return dh * 2.2 * sat + Math.abs(ha[2] - hb[2]) * 0.9 + Math.abs(ha[1] - hb[1]) * 0.35; };
  pals.forEach((p, i) => {
    const g = groups[groups.length - 1];
    if (g) { const m = g.reduce<Rgb>((a, j) => [a[0] + pals[j].dom[0] / g.length, a[1] + pals[j].dom[1] / g.length, a[2] + pals[j].dom[2] / g.length], [0, 0, 0]); if (dist(m, p.dom) < 0.26) { g.push(i); sid[i] = groups.length - 1; return; } }
    groups.push([i]); sid[i] = groups.length - 1;
  });
  const avg = (g: number[], f: (p: Pal) => Rgb): Rgb => g.reduce<Rgb>((a, j) => [a[0] + f(pals[j])[0] / g.length, a[1] + f(pals[j])[1] / g.length, a[2] + f(pals[j])[2] / g.length], [0, 0, 0]);
  const gp = groups.map<Pal>((g) => ({ mean: avg(g, (p) => p.mean), dom: avg(g, (p) => p.dom), acc: avg(g, (p) => p.acc), light: g.reduce((a, j) => a + pals[j].light / g.length, 0) }));
  const info = { sid, pal: sid.map((s) => gp[s]) }; setCache.set(A, info); return info;
}
interface Tone { top: Rgb; bot: Rgb; acc: Rgb; glow: Rgb; ink: Rgb; border: Rgb }
/** מצבע הסט: רקע בהיר ורך לסט בהיר, רקע עמוק ועשיר לסט כהה, וכתב בניגודיות הנכונה */
function toneOf(p: Pal): Tone {
  const [h, sat0, l0] = toHsl(p.dom), [ha, sa] = toHsl(p.acc), lightSet = p.light > 0.56;
  const sat = clamp(sat0 * 0.9 + 0.08, 0.18, 0.55), hue = sat0 < 0.12 ? ha : h;
  const top = lightSet ? fromHsl(hue, clamp(sat * 0.7, 0.14, 0.4), 0.9) : fromHsl(hue, sat, clamp(l0 * 0.85 + 0.08, 0.22, 0.36));
  const bot = lightSet ? fromHsl(hue, clamp(sat * 0.8, 0.16, 0.45), 0.78) : fromHsl(hue, clamp(sat + 0.05, 0.2, 0.6), clamp(l0 * 0.5 + 0.04, 0.1, 0.2));
  const acc = fromHsl(sa > 0.2 ? ha : hue, clamp(Math.max(sa, 0.45), 0.45, 0.85), lightSet ? 0.45 : 0.6);
  return { top, bot, acc, glow: acc, ink: lightSet ? fromHsl(hue, 0.35, 0.18) : [255, 252, 246], border: lightSet ? [255, 255, 255] : mixRgb([255, 255, 255], acc, 0.12) };
}
const mixTone = (a: Tone, b: Tone, t: number): Tone => ({ top: mixRgb(a.top, b.top, t), bot: mixRgb(a.bot, b.bot, t), acc: mixRgb(a.acc, b.acc, t), glow: mixRgb(a.glow, b.glow, t), ink: mixRgb(a.ink, b.ink, t), border: mixRgb(a.border, b.border, t) });

function drawAdapt(c: C, W: number, H: number, l: number, d: number, p: any, A: Assets, T: Theme) {
  const S = Math.min(W, H), n = A.imgs.length, intro = p.intro ?? 3, per = (d - intro) / n, info = setsOf(A);
  const lt = Math.max(0, l - intro), k = Math.min(n - 1, Math.floor(lt / per)), u = clamp((lt - k * per) / per), cur = l < intro ? 0 : k;
  const next = Math.min(n - 1, cur + 1), tA = toneOf(info.pal[cur]);
  const tone = l < intro || info.sid[cur] === info.sid[next] ? tA : mixTone(tA, toneOf(info.pal[next]), eIO(clamp((u - 0.6) / 0.4)));
  // רקע: מעבר צבע רך, זוהר בצבע המבטא, בוקה צף
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgbCss(tone.top)); g.addColorStop(1, rgbCss(tone.bot)); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const gl = c.createRadialGradient(W / 2, H * 0.46, 0, W / 2, H * 0.46, H * 0.7); gl.addColorStop(0, rgbCss(tone.glow, 0.3)); gl.addColorStop(1, rgbCss(tone.glow, 0)); c.fillStyle = gl; c.fillRect(0, 0, W, H);
  const r = rng(5); c.save();
  for (let i = 0; i < 9; i++) { const bx = r() * W, by = r() * H, br = S * (0.03 + r() * 0.07), sp = 0.02 + r() * 0.03; const x = (bx + Math.sin(l * sp * 6 + i) * S * 0.06 + W) % W, y = (by - l * H * sp * 0.5 + H * 2) % H; c.globalAlpha = 0.1 + r() * 0.12; c.fillStyle = rgbCss(i % 3 === 0 ? [255, 255, 255] : tone.acc); c.beginPath(); c.arc(x, y, br, 0, 6.2832); c.fill(); }
  c.restore();
  const vg = c.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.8); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.22)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
  // כרטיס תמונה שלם (בלי חיתוך), נכנס מהצד ומתיישר, הקודם דוהה מאחוריו
  const card = (idx: number, enter: number, alpha: number, life: number) => {
    const img = imgOf(A, idx), asp = img.width / img.height; let w = W * 0.86, h = w / asp; if (h > H * 0.7) { h = H * 0.7; w = h * asp; }
    const side = idx % 2 ? 1 : -1, e = eO(clamp(enter)), b = Math.max(8, S * 0.014), cy = H * 0.5;
    c.save(); c.globalAlpha = alpha; c.translate(W / 2 + (1 - e) * side * W * 0.45, cy); c.rotate((1 - e) * side * 0.07 + side * 0.008); const sc = 0.93 + 0.07 * e; c.scale(sc, sc);
    c.shadowColor = 'rgba(0,0,0,.38)'; c.shadowBlur = S * 0.055; c.shadowOffsetY = S * 0.014; c.fillStyle = rgbCss(tone.border); rr(c, -w / 2 - b, -h / 2 - b, w + 2 * b, h + 2 * b, S * 0.02); c.fill(); c.shadowColor = 'transparent';
    rr(c, -w / 2, -h / 2, w, h, S * 0.012); c.clip(); cover(c, img, -w / 2, -h / 2, w, h, 1 + 0.05 * life, 0, 0); c.restore();
  };
  if (l >= intro - 0.4) {
    if (cur > 0 && u < 0.35) card(cur - 1, 1, 1 - eO(clamp(u / 0.3)), 1);
    card(cur, l < intro ? (l - (intro - 0.35)) / 0.3 : u / 0.3, 1, l < intro ? 0 : u);
  }
  // כיתובים: מתחילים גדולים במרכז ואז עולים לראש המסך
  const ink = tone.ink, fam = famOf(T, 'he'), mv = eIO(clamp((l - (intro - 0.75)) / 0.75)), show = clamp(l / 0.7);
  const header = (p.header ?? '') as string, title = (p.title ?? '') as string;
  if (l < intro + 0.1) {
    const k0 = 1 - mv; c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl';
    if (p.age) { c.globalAlpha = eO(show) * k0; c.fillStyle = rgbCss(tone.acc); c.beginPath(); c.arc(W / 2, H * 0.27, S * 0.1, 0, 6.2832); c.fill(); c.fillStyle = '#fff'; setFont(c, 'normal', 800, S * 0.12, fam); c.fillText(String(p.age), W / 2, H * 0.27 + S * 0.006); }
    if (p.top) { c.globalAlpha = eO(show) * k0; c.fillStyle = rgbCss(ink); setFont(c, 'normal', 600, S * 0.055, fam); c.fillText(p.top, W / 2, H * 0.37); }
    c.globalAlpha = eO(show); c.fillStyle = rgbCss(ink); const ty = lerp(H * 0.46, H * 0.075, mv), ts = lerp(S * 0.17, S * 0.05, mv); setFont(c, 'normal', 800, ts, fam); c.fillText(title, W / 2, ty);
    if (p.sub) { c.globalAlpha = eO(clamp((l - 0.9) / 0.6)) * k0; setFont(c, 'normal', 500, S * 0.04, fam); c.fillStyle = rgbCss(ink, 0.85); c.fillText(p.sub, W / 2, H * 0.58); }
    c.restore();
  } else if (header) {
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl'; c.fillStyle = rgbCss(ink); setFont(c, 'normal', 800, S * 0.05, fam); c.fillText(header, W / 2, H * 0.075); c.restore();
  }
  // שורת מותג קטנה ופס התקדמות בצבע המבטא
  if (l >= intro) {
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'ltr'; c.fillStyle = rgbCss(ink, 0.7); setFont(c, 'normal', 500, S * 0.024, 'Montserrat'); (c as any).letterSpacing = `${S * 0.006}px`; c.fillText(p.footer ?? A.brand ?? '', W / 2, H * 0.935); (c as any).letterSpacing = '0px';
    c.fillStyle = rgbCss(tone.acc, 0.9); c.fillRect(W * 0.2, H * 0.965, W * 0.6 * clamp(lt / (per * n)), Math.max(4, S * 0.004)); c.fillStyle = rgbCss(ink, 0.18); c.fillRect(W * 0.2 + W * 0.6 * clamp(lt / (per * n)), H * 0.965, W * 0.6 * (1 - clamp(lt / (per * n))), Math.max(4, S * 0.004)); c.restore();
  }
}

// ---------- מעברים ----------
let layerCv: HTMLCanvasElement | null = null;
function layer(W: number, H: number) {
  if (!layerCv) layerCv = document.createElement('canvas');
  if (layerCv.width !== W || layerCv.height !== H) { layerCv.width = W; layerCv.height = H; }
  const x = layerCv.getContext('2d')!; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H);
  return { cv: layerCv, x };
}

function composite(c: C, cv: HTMLCanvasElement, kind: TransKind, k: number, W: number, H: number, a = 1) {
  const e = eIO(k);
  c.save();
  c.globalAlpha = a;
  switch (kind) {
    case 'fade': c.globalAlpha = a * (e); c.drawImage(cv, 0, 0); break;
    case 'slideL': c.drawImage(cv, (1 - eO(k)) * W, 0); break;
    case 'slideR': c.drawImage(cv, -(1 - eO(k)) * W, 0); break;
    case 'slideU': c.drawImage(cv, 0, (1 - eO(k)) * H); break;
    case 'slideD': c.drawImage(cv, 0, -(1 - eO(k)) * H); break;
    case 'whip': { try { c.filter = `blur(${((1 - k) * 0.025 * Math.min(W, H)).toFixed(1)}px)`; } catch { /* ללא תמיכה */ } c.drawImage(cv, (1 - eO(k)) * W * 1.1, 0); c.filter = 'none'; break; }
    case 'zoomIn': { const s = lerp(1.4, 1, eO(k)); c.globalAlpha = a * (clamp(k * 1.6)); c.translate(W / 2, H / 2); c.scale(s, s); c.translate(-W / 2, -H / 2); c.drawImage(cv, 0, 0); break; }
    case 'zoomOut': { const s = lerp(0.7, 1, eO(k)); c.globalAlpha = a * (clamp(k * 1.6)); c.translate(W / 2, H / 2); c.scale(s, s); c.translate(-W / 2, -H / 2); c.drawImage(cv, 0, 0); break; }
    case 'circle': { c.beginPath(); c.arc(W / 2, H / 2, e * Math.hypot(W, H) * 0.52, 0, 6.3); c.clip(); c.drawImage(cv, 0, 0); break; }
    case 'diag': { const o = e * (W + H) * 1.1 - H * 0.1; c.beginPath(); c.moveTo(0, 0); c.lineTo(o, 0); c.lineTo(o - H * 0.5, H); c.lineTo(0, H); c.closePath(); c.clip(); c.drawImage(cv, 0, 0); break; }
    case 'flash': { if (k > 0.35) c.drawImage(cv, 0, 0); c.globalAlpha = a * (Math.sin(k * Math.PI) * 0.9); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); break; }
    case 'whipH': { const ox = (1 - eO(k)) * W * 1.05; for (let i = 7; i >= 0; i--) { c.globalAlpha = i === 0 ? a : a * 0.16 * (1 - k) * (1 - i / 8); c.drawImage(cv, ox + i * W * 0.032 * (1 - k), 0); } break; }
    case 'glitch': { const n = 10, hh = H / n, r = rng(Math.floor(k * 24) + 5); for (let i = 0; i < n; i++) { const off = (1 - eO(k)) * (r() - 0.5) * W * 0.55; c.save(); c.beginPath(); c.rect(0, i * hh, W, hh + 1); c.clip(); c.globalAlpha = a * clamp(k * 3 + (r() < 0.3 ? 0.4 : 0)); c.drawImage(cv, off, 0); c.restore(); } break; }
    case 'zoomBlur': { const s = lerp(1.5, 1, eO(k)); try { c.filter = `blur(${((1 - k) * 0.03 * Math.min(W, H)).toFixed(1)}px)`; } catch { /* ללא תמיכה */ } c.globalAlpha = a * clamp(k * 2.2); c.translate(W / 2, H / 2); c.scale(s, s); c.translate(-W / 2, -H / 2); c.drawImage(cv, 0, 0); c.filter = 'none'; break; }
    case 'wipeR': { c.beginPath(); c.rect(W * (1 - e), 0, W * e + 1, H); c.clip(); c.drawImage(cv, 0, 0); break; }
    case 'wipeL': { c.beginPath(); c.rect(0, 0, W * e + 1, H); c.clip(); c.drawImage(cv, 0, 0); break; }
    case 'blur': { try { c.filter = `blur(${((1 - k) * 0.04 * Math.min(W, H)).toFixed(1)}px)`; } catch { /* ללא תמיכה */ } c.globalAlpha = a * (e); c.drawImage(cv, 0, 0); c.filter = 'none'; break; }
    default: c.drawImage(cv, 0, 0);
  }
  c.restore();
}

function drawScene(c: C, W: number, H: number, s: Scene, t: number, plan: Plan, A: Assets, I: TplInput) {
  const l = t - s.t0, d = s.t1 - s.t0, u = clamp(l / d), T = plan.theme, p = s.p;
  switch (s.kind) {
    case 'bg': drawBg(c, W, H, t, p, T); break;
    case 'fx': drawFx(c, W, H, l, d, t, p, T); break;
    case 'title': { const dr = p.drift ?? 0; if (dr) { const k = 1 + dr * u; c.translate(W / 2, H / 2); c.scale(k, k); c.translate(-W / 2, -H / 2); } for (const ln of p.lines as Line[]) drawLine(c, W, H, l, d, t, ln, T, p.out ?? 0.5); break; }
    case 'cover': drawCover(c, W, H, u, p, A); break;
    case 'blurcard': drawBlurCard(c, W, H, l, u, p, A, T); break;
    case 'arch': drawArch(c, W, H, l, u, p, A, T); break;
    case 'polaroid': drawPolaroid(c, W, H, l, p, A, T); break;
    case 'card': drawCard(c, W, H, l, p, A, T); break;
    case 'grid': drawGrid(c, W, H, l, u, p, A, T); break;
    case 'strip': drawFilmStrip(c, W, H, l, p, A); break;
    case 'split': drawSplit(c, W, H, l, u, p, A); break;
    case 'beat': drawBeat(c, W, H, l, p, A); break;
    case 'wall': drawWall(c, W, H, l, d, p, A, T); break;
    case 'badge': drawBadge(c, W, H, l, d, p, T); break;
    case 'logo': drawLogo(c, W, H, l, d, p, A); break;
    case 'rec': drawRec(c, W, H, l, d, t, p); break;
    case 'cards': drawCards(c, W, H, l, d, t, p, A); break;
    case 'duo': drawDuo(c, W, H, l, d, p, A); break;
    case 'btn': drawBtn(c, W, H, l, d, t, p, T); break;
    case 'ramp': drawRamp(c, W, H, l, d, p, A, T); break;
    case 'shutter': drawShutter(c, W, H, l, d, p, A, T); break;
    case 'tunnel': drawTunnel(c, W, H, l, d, p, A, T); break;
    case 'kaleido': drawKaleido(c, W, H, l, d, p, A); break;
    case 'adapt': drawAdapt(c, W, H, l, d, p, A, T); break;
    default: break;
  }
}

/** מצייר פריים בזמן t (שניות) לפי התוכנית. סדר המערך הוא סדר השכבות. */
export function renderPlan(c: C, W: number, H: number, t: number, plan: Plan, A: Assets, I: TplInput) {
  const tt = Math.min(Math.max(0, t), plan.total - 1e-3);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.fillStyle = plan.theme.bg; c.fillRect(0, 0, W, H); c.restore();
  for (const s of plan.scenes) {
    if (tt < s.t0 || tt >= s.t1) continue;
    const inD = s.inDur ?? 0, k = inD > 0 && s.in && s.in !== 'none' ? clamp((tt - s.t0) / inD) : 1;
    const ok = s.out ? clamp((s.t1 - tt) / s.out) : 1;
    if (k >= 1 && ok >= 1) { c.save(); drawScene(c, W, H, s, tt, plan, A, I); c.restore(); }
    else { const L = layer(W, H); drawScene(L.x, W, H, s, tt, plan, A, I); composite(c, L.cv, k >= 1 ? 'fade' : (s.in as TransKind), k >= 1 ? 1 : k, W, H, eIO(ok)); }
  }
}

/** תמונות מציינות מקום (לתצוגה מקדימה בלי תמונות): צבעוניות, כדי שאפשר לראות את הפריסה */
export function placeholderImgs(T: Theme, n = 8): HTMLCanvasElement[] {
  const cols = [['#E9C9BE', '#C99C8B'], ['#D9D2BE', '#A9B592'], ['#CBD6DD', '#8FA6B8'], ['#EAD6B4', '#C9A36A'], ['#DCC8D6', '#B58FA9'], ['#E3C9B0', '#B88E6E']];
  return Array.from({ length: n }, (_, i) => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 800; const x = c.getContext('2d')!;
    const [a, b] = cols[i % cols.length]; const gr = x.createLinearGradient(0, 0, 600, 800); gr.addColorStop(0, a); gr.addColorStop(1, b); x.fillStyle = gr; x.fillRect(0, 0, 600, 800);
    x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(300, 330, 120, 0, 6.3); x.fill(); x.beginPath(); x.ellipse(300, 640, 210, 190, 0, Math.PI, 0); x.fill();
    return c;
  });
}
