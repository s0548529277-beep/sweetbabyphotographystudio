// פסי קול מקוריים לתבניות הווידאו. הכול נוצר בקוד (סינתזה ב-Web Audio), בלי דגימות ובלי זכויות יוצרים.
// כל קטע הוא 30 שניות בדיוק: BPM = 8 × מספר התיבות, והשיא נופל על 26 השניות, כשהלוגו עולה.

import { FREEZE, FREEZE_RAMP, rampTimes } from './videoTiming';

type Ctx = OfflineAudioContext;
type Node = AudioNode;

export const MUSIC_SECONDS = 30;
const SR = 44100;
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
function rng(seed: number) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], MIXO = [0, 2, 4, 5, 7, 9, 10], PHRYG = [0, 1, 4, 5, 7, 8, 10];
const degMidi = (tonic: number, sc: number[], d: number) => { const n = sc.length, o = Math.floor(d / n), i = ((d % n) + n) % n; return tonic + sc[i] + 12 * o; };
const triad = (tonic: number, sc: number[], root: number, seventh = false) => [0, 2, 4, ...(seventh ? [6] : [])].map((k) => degMidi(tonic, sc, root + k));

// ---------- רצועות, רוורב והד ----------
interface Bus { ctx: Ctx; dry: GainNode; rev: GainNode; dly: GainNode; noise: AudioBuffer }

function makeIR(ctx: Ctx, secs: number, bright: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * secs), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  const r = rng(99);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch); let lp = 0;
    for (let n = 0; n < len; n++) {
      const x = n / len, env = Math.pow(1 - x, 2.6) * Math.exp(-x * 2.2);
      const a = clamp(bright * (1 - x * 0.9), 0.03, 1);
      lp += ((r() * 2 - 1) - lp) * a;
      d[n] = lp * env * (n < 400 ? n / 400 : 1);
    }
  }
  return ir;
}

function makeBus(ctx: Ctx, o: { revSecs: number; revWet: number; revBright?: number; dlyBeat?: number; dlyFb?: number; dlyWet?: number }): { bus: Bus; out: Node } {
  const master = ctx.createGain(); master.gain.value = 1;
  const dry = ctx.createGain(); dry.gain.value = 1; dry.connect(master);
  const rev = ctx.createGain(); rev.gain.value = o.revWet;
  const conv = ctx.createConvolver(); conv.buffer = makeIR(ctx, o.revSecs, o.revBright ?? 0.5);
  rev.connect(conv); conv.connect(master);
  const dly = ctx.createGain(); dly.gain.value = o.dlyWet ?? 0;
  if ((o.dlyWet ?? 0) > 0) {
    const dl = ctx.createDelay(2), dr = ctx.createDelay(2), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
    dl.delayTime.value = o.dlyBeat ?? 0.375; dr.delayTime.value = (o.dlyBeat ?? 0.375) * 1.5; fb.gain.value = o.dlyFb ?? 0.35; lp.type = 'lowpass'; lp.frequency.value = 3800;
    const pan1 = ctx.createStereoPanner(), pan2 = ctx.createStereoPanner(); pan1.pan.value = -0.6; pan2.pan.value = 0.6;
    dly.connect(dl); dl.connect(lp); lp.connect(dr); dr.connect(fb); fb.connect(dl);
    dl.connect(pan1); dr.connect(pan2); pan1.connect(master); pan2.connect(master); pan1.connect(conv); pan2.connect(conv);
  }
  const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const nd = noise.getChannelData(0); const r = rng(5); for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
  return { bus: { ctx, dry, rev, dly, noise }, out: master };
}

/** שולח צליל לרצועה: dry, רוורב והד */
function send(b: Bus, src: Node, o: { vol: number; rev?: number; dly?: number; pan?: number }) {
  const g = b.ctx.createGain(); g.gain.value = o.vol; src.connect(g);
  let tail: Node = g;
  if (o.pan) { const p = b.ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); tail = p; }
  tail.connect(b.dry);
  if (o.rev) { const r = b.ctx.createGain(); r.gain.value = o.rev; tail.connect(r); r.connect(b.rev); }
  if (o.dly) { const d = b.ctx.createGain(); d.gain.value = o.dly; tail.connect(d); d.connect(b.dly); }
}

// ---------- כלים ----------
interface Note { t: number; d: number; m: number; v: number }
type Inst = (b: Bus, n: Note, o: { vol: number; rev?: number; dly?: number; pan?: number }) => void;

function decay(g: GainNode, t: number, peak: number, tau: number, atk = 0.004) {
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + atk); g.gain.setTargetAtTime(0, t + atk, tau);
}
function partials(b: Bus, t: number, f: number, parts: [number, number, number][], vol: number, life: number, o: { rev?: number; dly?: number; pan?: number }) {
  const mix = b.ctx.createGain();
  for (const [ratio, amp, tau] of parts) {
    if (f * ratio > 16000) continue;
    const osc = b.ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f * ratio;
    const g = b.ctx.createGain(); decay(g, t, amp, tau); osc.connect(g); g.connect(mix); osc.start(t); osc.stop(t + life);
  }
  send(b, mix, { ...o, vol });
}

const musicBox: Inst = (b, n, o) => { const f = mtof(n.m); partials(b, n.t, f, [[1, 0.55, 0.9], [2.76, 0.2, 0.35], [5.4, 0.08, 0.16], [8.9, 0.04, 0.08]], n.v * o.vol, 3.5, o); };
const bell: Inst = (b, n, o) => { const f = mtof(n.m); partials(b, n.t, f, [[1, 0.5, 1.3], [2.4, 0.25, 0.7], [4.1, 0.12, 0.35], [6.3, 0.06, 0.18]], n.v * o.vol, 5, o); };
const marimba: Inst = (b, n, o) => { const f = mtof(n.m); partials(b, n.t, f, [[1, 0.6, 0.28], [4, 0.2, 0.05], [10, 0.05, 0.02]], n.v * o.vol, 2, o); };
const kalimba: Inst = (b, n, o) => { const f = mtof(n.m); partials(b, n.t, f, [[1, 0.55, 0.5], [2, 0.18, 0.2], [5.9, 0.07, 0.03]], n.v * o.vol, 3, o); };
const epiano: Inst = (b, n, o) => { const f = mtof(n.m); partials(b, n.t, f, [[1, 0.5, 0.9], [2, 0.22, 0.5], [3.01, 0.07, 0.3], [7, 0.12, 0.07]], n.v * o.vol, 4, o); };
const vibes: Inst = (b, n, o) => { const f = mtof(n.m); partials(b, n.t, f, [[1, 0.5, 1.1], [4, 0.14, 0.4], [10, 0.04, 0.1]], n.v * o.vol, 4.5, o); };

const piano: Inst = (b, n, o) => {
  const ctx = b.ctx, f = mtof(n.m), t = n.t;
  const tau = clamp(2.0 - f / 650, 0.32, 1.7) * (0.75 + Math.min(1, n.d) * 0.35);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400 + n.v * 5200; lp.Q.value = 0.3;
  const mix = ctx.createGain();
  const amps = [1, 0.5, 0.33, 0.2, 0.12, 0.07];
  amps.forEach((a, i) => {
    const h = i + 1; const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f * h * (1 + 0.00035 * h * h);
    const g = ctx.createGain(); decay(g, t, a * 0.5, tau / Math.pow(h, 0.55), 0.003); osc.connect(g); g.connect(mix); osc.start(t); osc.stop(t + tau * 6);
  });
  const hs = ctx.createBufferSource(); hs.buffer = b.noise; const hb = ctx.createBiquadFilter(); hb.type = 'bandpass'; hb.frequency.value = 2400 + f; hb.Q.value = 0.8;
  const hg = ctx.createGain(); decay(hg, t, 0.14 * n.v, 0.012, 0.001); hs.connect(hb); hb.connect(hg); hg.connect(lp); hs.start(t, 0, 0.1);
  mix.connect(lp); send(b, lp, { ...o, vol: n.v * o.vol });
};

const pluck: Inst = (b, n, o) => {
  const ctx = b.ctx, f = mtof(n.m), t = n.t;
  const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = f;
  const osc2 = ctx.createOscillator(); osc2.type = 'triangle'; osc2.frequency.value = f * 2.003;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.5; lp.frequency.setValueAtTime(Math.min(9000, f * 9), t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.4), t + 0.28);
  const g = ctx.createGain(); decay(g, t, 0.4, 0.2, 0.003);
  const g2 = ctx.createGain(); g2.gain.value = 0.25; osc.connect(lp); osc2.connect(g2); g2.connect(lp); lp.connect(g);
  osc.start(t); osc2.start(t); osc.stop(t + 1.6); osc2.stop(t + 1.6);
  send(b, g, { ...o, vol: n.v * o.vol });
};

const oud: Inst = (b, n, o) => {
  const ctx = b.ctx, f = mtof(n.m), t = n.t;
  const osc = ctx.createOscillator(); osc.type = 'square'; osc.frequency.value = f;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(3200, f * 3); bp.Q.value = 1.2;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(700, t + 0.3);
  const g = ctx.createGain(); decay(g, t, 0.5, 0.17, 0.002);
  osc.connect(bp); bp.connect(lp); lp.connect(g); osc.start(t); osc.stop(t + 1.2);
  send(b, g, { ...o, vol: n.v * o.vol });
};

const bass: Inst = (b, n, o) => {
  const ctx = b.ctx, f = mtof(n.m), t = n.t;
  const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
  const tri = ctx.createOscillator(); tri.type = 'triangle'; tri.frequency.value = f;
  const tg = ctx.createGain(); tg.gain.value = 0.35; tri.connect(tg);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.75, t + 0.012); g.gain.setTargetAtTime(0.0, t + Math.max(0.1, n.d * 0.8), 0.12);
  osc.connect(g); tg.connect(g); osc.start(t); tri.start(t); osc.stop(t + n.d + 0.8); tri.stop(t + n.d + 0.8);
  send(b, g, { ...o, vol: n.v * o.vol });
};

function pad(b: Bus, t: number, d: number, midis: number[], vol: number, o: { atk: number; rel: number; cut: number; rev?: number; vib?: boolean; wave?: OscillatorType }) {
  const ctx = b.ctx;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(o.cut * 0.6, t); lp.frequency.linearRampToValueAtTime(o.cut, t + o.atk + 0.5); lp.Q.value = 0.4;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + o.atk); g.gain.setValueAtTime(1, t + d); g.gain.linearRampToValueAtTime(0, t + d + o.rel);
  midis.forEach((m, i) => {
    for (const dt of [-8, 8]) {
      const osc = ctx.createOscillator(); osc.type = o.wave ?? 'sawtooth'; osc.frequency.value = mtof(m); osc.detune.value = dt + i * 1.5;
      if (o.vib) { const l = ctx.createOscillator(); l.frequency.value = 5.2 + i * 0.2; const lg = ctx.createGain(); lg.gain.value = 7; l.connect(lg); lg.connect(osc.detune); l.start(t); l.stop(t + d + o.rel + 0.1); }
      const og = ctx.createGain(); og.gain.value = 0.09; osc.connect(og); og.connect(lp); osc.start(t); osc.stop(t + d + o.rel + 0.1);
    }
  });
  lp.connect(g); send(b, g, { vol, rev: o.rev ?? 0.5 });
}

// ---------- תופים ואפקטים ----------
let nzRand = rng(1234);
function nz(b: Bus, t: number, dur: number) { const s = b.ctx.createBufferSource(); s.buffer = b.noise; s.start(t, nzRand() * 1.5, dur + 0.05); return s; }
const kick = (b: Bus, t: number, v = 1, o: { vol: number; pitch?: number }) => {
  const ctx = b.ctx, osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.setValueAtTime(150 * (o.pitch ?? 1), t); osc.frequency.exponentialRampToValueAtTime(44, t + 0.13);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.95, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34); osc.connect(g); osc.start(t); osc.stop(t + 0.4);
  send(b, g, { vol: v * o.vol });
};
const snare = (b: Bus, t: number, v = 1, o: { vol: number; rev?: number }) => {
  const ctx = b.ctx, s = nz(b, t, 0.25), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.7;
  const g = ctx.createGain(); decay(g, t, 0.5, 0.075, 0.001); s.connect(bp); bp.connect(g);
  const tri = ctx.createOscillator(); tri.type = 'triangle'; tri.frequency.setValueAtTime(220, t); tri.frequency.exponentialRampToValueAtTime(160, t + 0.08);
  const tg = ctx.createGain(); decay(tg, t, 0.3, 0.06, 0.001); tri.connect(tg); tri.start(t); tri.stop(t + 0.3);
  const m = ctx.createGain(); g.connect(m); tg.connect(m); send(b, m, { vol: v * o.vol, rev: o.rev ?? 0.2 });
};
const hat = (b: Bus, t: number, v = 1, o: { vol: number; open?: boolean; pan?: number }) => {
  const ctx = b.ctx, s = nz(b, t, 0.3), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7500;
  const g = ctx.createGain(); decay(g, t, 0.22, o.open ? 0.11 : 0.025, 0.001); s.connect(hp); hp.connect(g); send(b, g, { vol: v * o.vol, pan: o.pan });
};
const clap = (b: Bus, t: number, v = 1, o: { vol: number; rev?: number }) => {
  const ctx = b.ctx, m = ctx.createGain();
  [0, 0.011, 0.022].forEach((dt, i) => { const s = nz(b, t + dt, 0.2), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.1; const g = ctx.createGain(); decay(g, t + dt, i === 2 ? 0.45 : 0.3, i === 2 ? 0.1 : 0.012, 0.001); s.connect(bp); bp.connect(g); g.connect(m); });
  send(b, m, { vol: v * o.vol, rev: o.rev ?? 0.25 });
};
const shaker = (b: Bus, t: number, v = 1, o: { vol: number; pan?: number }) => {
  const ctx = b.ctx, s = nz(b, t, 0.15), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6200; bp.Q.value = 1.2;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.012); g.gain.setTargetAtTime(0, t + 0.012, 0.035); s.connect(bp); bp.connect(g); send(b, g, { vol: v * o.vol, pan: o.pan });
};
const drum = (b: Bus, t: number, kind: 'dum' | 'tak' | 'tom', v = 1, o: { vol: number; rev?: number }) => {
  const ctx = b.ctx, m = ctx.createGain();
  if (kind === 'tak') { const s = nz(b, t, 0.1), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000; const g = ctx.createGain(); decay(g, t, 0.35, 0.025, 0.001); s.connect(hp); hp.connect(g); g.connect(m); const osc = ctx.createOscillator(); osc.frequency.value = 430; const og = ctx.createGain(); decay(og, t, 0.25, 0.035, 0.001); osc.connect(og); og.connect(m); osc.start(t); osc.stop(t + 0.2); }
  else { const osc = ctx.createOscillator(); osc.type = 'sine'; const f0 = kind === 'tom' ? 100 : 190; osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(f0 * 0.58, t + 0.16); const g = ctx.createGain(); decay(g, t, 0.8, kind === 'tom' ? 0.34 : 0.14, 0.002); osc.connect(g); g.connect(m); osc.start(t); osc.stop(t + 1.5);
    const s = nz(b, t, 0.05), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; const ng = ctx.createGain(); decay(ng, t, 0.25, 0.02, 0.001); s.connect(lp); lp.connect(ng); ng.connect(m); }
  send(b, m, { vol: v * o.vol, rev: o.rev ?? 0.2 });
};
const crash = (b: Bus, t: number, vol: number, secs = 1.8) => {
  const ctx = b.ctx, s = nz(b, t, secs), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5200; const g = ctx.createGain(); decay(g, t, 0.35, secs / 3.5, 0.002); s.connect(hp); hp.connect(g); send(b, g, { vol, rev: 0.4 });
};
function riser(b: Bus, t0: number, t1: number, vol: number) {
  const ctx = b.ctx, s = nz(b, t0, t1 - t0 + 0.2), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2; bp.frequency.setValueAtTime(300, t0); bp.frequency.exponentialRampToValueAtTime(7000, t1);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.5, t1); g.gain.linearRampToValueAtTime(0, t1 + 0.03); s.connect(bp); bp.connect(g);
  const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.setValueAtTime(180, t0); osc.frequency.exponentialRampToValueAtTime(1400, t1); const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t0); og.gain.exponentialRampToValueAtTime(0.06, t1); og.gain.linearRampToValueAtTime(0, t1 + 0.03); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; osc.connect(lp); lp.connect(og); osc.start(t0); osc.stop(t1 + 0.1);
  const m = ctx.createGain(); g.connect(m); og.connect(m); send(b, m, { vol, rev: 0.35 });
}
function impact(b: Bus, t: number, vol: number, deep = true) {
  const ctx = b.ctx;
  if (deep) { const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.setValueAtTime(70, t); osc.frequency.exponentialRampToValueAtTime(30, t + 1.3); const g = ctx.createGain(); decay(g, t, 0.9, 0.6, 0.004); osc.connect(g); osc.start(t); osc.stop(t + 3); send(b, g, { vol, rev: 0.2 }); }
  const s = nz(b, t, 1.2), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; const g2 = ctx.createGain(); decay(g2, t, 0.4, 0.4, 0.002); s.connect(lp); lp.connect(g2); send(b, g2, { vol: vol * 0.8, rev: 0.5 });
  crash(b, t, vol * 0.5, 2.2);
}
function crackle(b: Bus, vol: number, from: number, to: number, seed: number) {
  const r = rng(seed); for (let t = from; t < to; t += 0.03 + r() * 0.12) { if (r() < 0.55) continue; const s = nz(b, t, 0.01), hp = b.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500 + r() * 3000; const g = b.ctx.createGain(); decay(g, t, 0.15 + r() * 0.5, 0.0025, 0.0005); s.connect(hp); hp.connect(g); send(b, g, { vol: vol * (0.3 + r() * 0.7), pan: r() * 2 - 1 }); }
}

// ---------- מלחין: מנגינה מתחלפת לפי האקורדים ----------
interface Style {
  id: string; bpm: number; bars: number; tonic: number; scale: number[]; prog: number[]; seven?: boolean; seed: number;
  rev: { secs: number; wet: number; bright?: number }; dly?: { beat: number; fb: number; wet: number };
  melody?: { inst: Inst; range: [number, number]; rhythms: [number, number][][]; vol: number; from: number; to?: number; rev?: number; dly?: number; maxStep?: number; upBias?: number };
  arp?: { inst: Inst; vol: number; from: number; to?: number; pat: number[]; per: number; oct?: number; rev?: number; dly?: number };
  pad?: { vol: number; atk: number; rel: number; cut: number; from: number; to?: number; vib?: boolean; oct?: number; wave?: OscillatorType };
  bass?: { vol: number; from: number; to?: number; pat: [number, number, number][]; inst?: Inst };
  kit?: { from: number; to?: number; kick?: number[]; snare?: number[]; clap?: number[]; hat?: number[]; openHat?: number[]; shaker?: number[]; dum?: number[]; tak?: number[]; vol: number; swing?: number; half?: [number, number] };
  taiko?: number[]; fx: { riserFrom: number; impactDeep: boolean; chime: Inst; crackle?: boolean; boomEvery?: number; soft?: boolean };
  /** חלונות השתקה של כל המוזיקה: [מ-, עד-, שניות לחזרה הדרגתית] */
  mute?: [number, number, number][];
  /** מסנן עליונים על כל המיקס (הרץ): מרכך צלילים חדים */
  lp?: number;
  /** אירועים מיוחדים שעוברים דרך הרצועה (מעורבלים עם השאר) */
  custom?: (k: K) => void;
  /** אירועים שעוקפים את ההשתקה (דופק, קליק): נשלחים ישר לפלט */
  raw?: (k: K) => void;
}
interface K { ctx: Ctx; bus: Bus; out: AudioNode; B: number; beat: number; st: Style }

/** מנגינה: מקצבי תיבה שחוזרים, צעדים בסולם, ובכל פעמה חזקה נוחתים על צליל של האקורד */
function composeMelody(st: Style, t0: number, B: number) {
  const m = st.melody!; const r = rng(st.seed + 7);
  const barsN = st.bars, cyc = 4;
  const rhythm: [number, number][][] = [], steps: number[][] = [];
  for (let c = 0; c < cyc; c++) {
    rhythm.push(m.rhythms[Math.floor(r() * m.rhythms.length)]);
    steps.push(rhythm[c].map(() => { const x = r(); const mx = m.maxStep ?? 2; const s = Math.round((x - 0.5 + (m.upBias ?? 0) * 0.1) * (mx * 2 + 1)); return clamp(s, -mx, mx); }));
  }
  const lo = m.range[0], hi = m.range[1];
  let cur = Math.round(((lo + hi) / 2 - st.tonic) / 12 * st.scale.length);
  const events: Note[] = [];
  const st16 = B / 16;
  for (let b = m.from; b < (m.to ?? barsN); b++) {
    const root = st.prog[b % st.prog.length], cd = [0, 2, 4].map((k) => root + k);
    const cycle = Math.floor(b / cyc), c = b % cyc;
    rhythm[c].forEach(([pos, dur], i) => {
      let step = steps[c][i]; if (cycle % 2 === 1 && i === rhythm[c].length - 1) step = -step;
      let cand = cur + step;
      const strong = pos % 4 === 0;
      if (strong) { let best = cand, bd = 99; for (let d = cand - 4; d <= cand + 4; d++) { const mod = ((d - root) % 7 + 7) % 7; if ([0, 2, 4].includes(mod)) { const dist = Math.abs(d - cand); if (dist < bd) { bd = dist; best = d; } } } cand = best; }
      let midi = degMidi(st.tonic, st.scale, cand);
      while (midi > hi) { cand -= st.scale.length; midi = degMidi(st.tonic, st.scale, cand); }
      while (midi < lo) { cand += st.scale.length; midi = degMidi(st.tonic, st.scale, cand); }
      cur = cand; void cd;
      events.push({ t: t0 + b * B + pos * st16, d: dur * st16, m: midi, v: strong ? 0.95 : 0.75 });
    });
  }
  return events;
}

function energyAt(t: number): number { // עקומת עוצמה כללית: בנייה, שיא ב-26 ואז רגיעה
  if (t < 26) return 0.62 + 0.38 * clamp(t / 20, 0, 1);
  return 0.55;
}

function composeStyle(ctx: Ctx, st: Style, only?: string, trim: Record<string, number> = {}) {
  nzRand = rng(st.seed * 7 + 1);
  const on = (k: string) => !only || only === k;
  const tr = (k: string) => trim[k] ?? 1;
  const B = MUSIC_SECONDS / st.bars, beat = B / 4, step = beat / 4;
  const { bus, out } = makeBus(ctx, { revSecs: st.rev.secs, revWet: st.rev.wet, revBright: st.rev.bright, dlyBeat: st.dly?.beat ? st.dly.beat * beat : undefined, dlyFb: st.dly?.fb, dlyWet: st.dly?.wet });
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2; comp.knee.value = 12;
  const mg = ctx.createGain(); mg.gain.setValueAtTime(0, 0); mg.gain.linearRampToValueAtTime(0.92, 0.06); mg.gain.setValueAtTime(0.92, MUSIC_SECONDS - 1.6); mg.gain.linearRampToValueAtTime(0, MUSIC_SECONDS);
  if (st.lp) { const mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = st.lp; mlp.Q.value = 0.5; out.connect(mlp); mlp.connect(comp); } else out.connect(comp);
  comp.connect(mg); mg.connect(ctx.destination);
  const rawOut = ctx.createGain(); rawOut.gain.value = 1; rawOut.connect(ctx.destination);
  for (const [a0, b0, fi] of st.mute ?? []) { mg.gain.setValueAtTime(0.92, a0 - 0.02); mg.gain.linearRampToValueAtTime(0, a0); mg.gain.setValueAtTime(0, b0); mg.gain.linearRampToValueAtTime(0.92, b0 + fi); }
  const r = rng(st.seed);
  const tAt = (bar: number, b16: number) => bar * B + b16 * step;
  const LOGO = 26;

  // רקע: פד
  if (st.pad && on('pad')) {
    for (let b = st.pad.from; b < (st.pad.to ?? st.bars); b++) {
      const root = st.prog[b % st.prog.length]; const ch = triad(st.tonic + (st.pad.oct ?? 0), st.scale, root, st.seven);
      const t = tAt(b, 0); const e = energyAt(t);
      pad(bus, t, B * 0.98, ch, st.pad.vol * tr('pad') * e, { atk: st.pad.atk, rel: st.pad.rel, cut: st.pad.cut, vib: st.pad.vib, wave: st.pad.wave });
    }
  }
  // ארפג'יו
  if (st.arp && on('arp')) {
    const a = st.arp;
    for (let b = a.from; b < (a.to ?? st.bars); b++) {
      const root = st.prog[b % st.prog.length]; const ch = triad(st.tonic + (a.oct ?? 0), st.scale, root, st.seven);
      const n = Math.round(16 / a.per);
      for (let i = 0; i < n; i++) { const idx = a.pat[i % a.pat.length]; const m = ch[idx % ch.length] + 12 * Math.floor(idx / ch.length); const t = tAt(b, i * a.per); a.inst(bus, { t, d: a.per * step, m, v: (0.5 + 0.35 * ((i % 4 === 0) ? 1 : 0.6)) * energyAt(t) }, { vol: a.vol * tr('arp'), rev: a.rev ?? 0.35, dly: a.dly ?? 0, pan: (i % 2 ? 0.25 : -0.25) }); }
    }
  }
  // בס
  if (st.bass && on('bass')) {
    const bs = st.bass;
    for (let b = bs.from; b < (bs.to ?? st.bars); b++) {
      const root = st.prog[b % st.prog.length]; const ch = triad(st.tonic - 12, st.scale, root, st.seven);
      for (const [pos, dur, idx] of bs.pat) { const t = tAt(b, pos); (bs.inst ?? bass)(bus, { t, d: dur * step, m: ch[idx % ch.length], v: 0.9 * energyAt(t) }, { vol: bs.vol * tr('bass') }); }
    }
  }
  // מנגינה
  if (st.melody && on('melody')) {
    const m = st.melody; for (const n of composeMelody(st, 0, B)) { if (n.t >= LOGO + 0.3) continue; m.inst(bus, { ...n, v: n.v * energyAt(n.t) }, { vol: m.vol * tr('melody'), rev: m.rev ?? 0.35, dly: m.dly ?? 0.15, pan: (n.m % 3 - 1) * 0.15 }); }
  }
  // תופים
  if (st.kit && on('kit')) {
    const k = { ...st.kit, vol: st.kit.vol * tr('kit') };
    for (let b = k.from; b < (k.to ?? st.bars); b++) {
      const t0 = tAt(b, 0), e = energyAt(t0); if (t0 >= LOGO - 0.05) break;
      const halfTime = k.half && t0 >= k.half[0] && t0 < k.half[1];
      const place = (arr: number[] | undefined, fn: (t: number, v: number) => void, vel = 1, only?: number[]) => { arr?.forEach((p) => { if (only && !only.includes(p)) return; const sw = (p % 4 === 2 && k.swing) ? k.swing * step : 0; fn(tAt(b, p) + sw, vel * e * (p % 4 === 0 ? 1 : 0.8)); }); };
      place(k.kick, (t, v) => kick(bus, t, v, { vol: k.vol }), 1, halfTime ? [0, 8] : undefined);
      place(k.snare, (t, v) => snare(bus, t, v, { vol: k.vol * 0.8 }), 1, halfTime ? [8] : undefined);
      place(k.clap, (t, v) => clap(bus, t, v, { vol: k.vol * 0.8 }), 1, halfTime ? [8] : undefined);
      place(k.hat, (t, v) => hat(bus, t, v * (0.7 + r() * 0.3), { vol: k.vol * 0.55, pan: r() * 0.6 - 0.3 }));
      place(k.openHat, (t, v) => hat(bus, t, v, { vol: k.vol * 0.5, open: true }));
      place(k.shaker, (t, v) => shaker(bus, t, v * (0.7 + r() * 0.3), { vol: k.vol * 0.7, pan: r() * 0.8 - 0.4 }));
      place(k.dum, (t, v) => drum(bus, t, 'dum', v, { vol: k.vol }));
      place(k.tak, (t, v) => drum(bus, t, 'tak', v, { vol: k.vol }));
    }
  }
  if (st.taiko && on('kit')) for (const t of st.taiko) drum(bus, t, 'tom', 1, { vol: 0.9, rev: 0.4 });

  if (only && only !== 'fx') return;
  { const K0: K = { ctx, bus, out: rawOut, B, beat, st }; st.custom?.(K0); st.raw?.(K0); }
  // בנייה לקראת הלוגו ופגיעה ב-26 שניות
  if (st.fx.soft) { const sw = triad(st.tonic, st.scale, 0, false); pad(bus, LOGO - 1.6, 1.9, [...sw, sw[0] + 12], 0.4, { atk: 1.4, rel: 0.5, cut: 1300, rev: 0.6 }); }
  else { riser(bus, st.fx.riserFrom, LOGO, 0.5); impact(bus, LOGO, 0.8, st.fx.impactDeep); }
  // צלצול סיום: טריאדה גבוהה שעולה והולכת ונמוגה
  const fin = triad(st.tonic + 12, st.scale, 0, false);
  [0, 1, 2, 1, 2, 0].forEach((idx, i) => st.fx.chime(bus, { t: LOGO + 0.15 + i * (beat * 1.5), d: beat, m: fin[idx % 3] + 12 * (idx > 2 ? 1 : 0) + (i === 5 ? 12 : 0), v: 0.7 - i * 0.07 }, { vol: st.fx.soft ? 0.34 : 0.5, rev: 0.6, dly: 0.3 }));
  // אקורד סיום ארוך
  const endCh = triad(st.tonic, st.scale, 0, false);
  pad(bus, LOGO, 4, [...endCh, endCh[0] + 12], st.fx.soft ? 0.55 : 0.7, st.fx.soft ? { atk: 0.5, rel: 2.0, cut: 1500, rev: 0.6 } : { atk: 0.15, rel: 1.5, cut: 2400, rev: 0.6 });
  if (st.fx.crackle) crackle(bus, 0.5, 0, MUSIC_SECONDS - 1, st.seed + 3);
}


// ---------- צלילים מיוחדים לתבניות האינסטגרם ----------
/** תקתוק מכני קצר, בגובה שעולה ככל שהזמן דוהר */
const tickSound = (b: Bus, t: number, v: number, f: number) => {
  const ctx = b.ctx, osc = ctx.createOscillator(); osc.type = 'square'; osc.frequency.value = f;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 1.4; bp.Q.value = 5;
  const g = ctx.createGain(); decay(g, t, 0.5, 0.011, 0.0008); osc.connect(bp); bp.connect(g); osc.start(t); osc.stop(t + 0.06);
  const s = nz(b, t, 0.03), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500; const ng = ctx.createGain(); decay(ng, t, 0.25, 0.006, 0.0005); s.connect(hp); hp.connect(ng);
  const m = ctx.createGain(); g.connect(m); ng.connect(m); send(b, m, { vol: v, rev: 0.12 });
};
/** שאגת אוויר שעוברת על פנינו (עולה: מתקרבת, יורדת: מתרחקת) */
const whoosh = (b: Bus, t: number, dur: number, vol: number, up = true) => {
  const ctx = b.ctx, s = nz(b, t, dur + 0.1), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.3;
  bp.frequency.setValueAtTime(up ? 300 : 5200, t); bp.frequency.exponentialRampToValueAtTime(up ? 5200 : 260, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + dur * (up ? 0.82 : 0.18)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(bp); bp.connect(g); send(b, g, { vol, rev: 0.35, pan: up ? -0.3 : 0.3 });
};
/** גלגול סנרים מואץ לקראת ירידה */
const snareRoll = (b: Bus, from: number, to: number, vol: number) => {
  let t = from; const total = to - from;
  while (t < to - 0.02) { const k = (t - from) / total; snare(b, t, 0.45 + 0.55 * k, { vol, rev: 0.15 }); t += 0.25 * Math.pow(0.11 / 0.25, k); }
};
/** דופק לב: פעימה נמוכה ורכה, ישר לפלט */
const rawThump = (ctx: Ctx, out: AudioNode, t: number, v: number) => {
  for (const [f0, f1, a] of [[72, 38, 1], [150, 90, 0.45]] as const) {
    const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(f1, t + 0.16);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.3); osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + 0.4);
  }
};
/** קליק של תריס מצלמה: שני קליקים חדים וקצה עמום */
const rawClick = (ctx: Ctx, out: AudioNode, noise: AudioBuffer, t: number, v: number) => {
  const burst = (dt: number, f: number, tau: number, pk: number) => { const s = ctx.createBufferSource(); s.buffer = noise; s.start(t + dt, nzRand() * 1.5, 0.2); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 1.6; const g = ctx.createGain(); g.gain.setValueAtTime(pk * v, t + dt); g.gain.exponentialRampToValueAtTime(0.0008, t + dt + tau * 6); s.connect(bp); bp.connect(g); g.connect(out); };
  burst(0, 2600, 0.012, 1); burst(0.052, 1300, 0.018, 0.8); burst(0.16, 800, 0.03, 0.3);
  rawThump(ctx, out, t + 0.01, v * 0.5);
};
/** יניקת אוויר כשהאיריס נסגר */
const rawSuck = (ctx: Ctx, out: AudioNode, noise: AudioBuffer, t: number, dur: number, v: number) => {
  const s = ctx.createBufferSource(); s.buffer = noise; s.start(t, nzRand() * 1.5, dur + 0.1); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(6500, t); bp.frequency.exponentialRampToValueAtTime(160, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(bp); bp.connect(g); g.connect(out);
};

const freezeCustom = (k: K) => {
  const { bus, B, st } = k;
  // תקתוק מואץ, זהה לחיתוכי התמונות בסרטון
  rampTimes(FREEZE_RAMP.dur, FREEZE_RAMP.p0, FREEZE_RAMP.p1).forEach((t) => { const u = t / FREEZE_RAMP.dur; tickSound(bus, t, 0.5 + 0.7 * u, 650 + 1900 * u); });
  riser(bus, 8.4, FREEZE.at - 0.02, 0.4);
  // אחרי ההקפאה: בס ארוך וחם ודופק רך שמתחזק לקראת השם
  for (let bar = 8; bar < 13; bar++) bass(bus, { t: bar * B, d: B, m: st.tonic - 12 + st.scale[st.prog[bar % st.prog.length] % 7], v: 0.9 }, { vol: 0.13 });
  for (let t = 22; t < 26 - 0.01; t += 0.5) kick(bus, t, 0.3 + 0.4 * ((t - 22) / 4), { vol: 0.45, pitch: 0.8 });
};
const freezeRaw = (k: K) => {
  const { ctx, out, bus } = k, t0 = FREEZE.at;
  rawSuck(ctx, out, bus.noise, t0, 0.45, 0.3);
  FREEZE.beats.forEach((b, i) => rawThump(ctx, out, t0 + b, i % 2 ? 0.26 : 0.4));
  rawClick(ctx, out, bus.noise, t0 + FREEZE.click, 0.62);
};

const WARP_WORDS: [number, number][] = [[2.0, 3.2], [5.6, 3.0], [9.0, 2.8], [12.2, 3.4], [16.0, 2.5]];
const warpCustom = (k: K) => {
  const { bus, B, st } = k;
  WARP_WORDS.forEach(([t, d]) => whoosh(bus, t + d * 0.35, 1.2, 0.42, true));
  riser(bus, 3.6, 7.6, 0.22); riser(bus, 11.6, 15.6, 0.3); riser(bus, 17.4, 19.93, 0.5);
  impact(bus, 20.46, 0.8, true);
  for (let bar = 10; bar < 13; bar++) bass(bus, { t: bar * B + 0.46, d: B, m: st.tonic - 12 + st.scale[st.prog[bar % st.prog.length] % 7], v: 0.9 }, { vol: 0.14 });
};

const kaleidoCustom = (k: K) => {
  const { bus, B, beat } = k, step = beat / 4;
  // בנייה: סנרים מואצים ורייזר, ואז ירידה ב-12.0
  riser(bus, 8.0, 11.8, 0.4); snareRoll(bus, 10.0, 11.8, 0.5);
  impact(bus, 12.0, 0.95, true);
  // גרוב מלא אחרי הירידה: קיק בכל פעמה, כפיים ושקשוק
  for (let bar = 6; bar < 11; bar++) {
    const t0 = bar * B;
    for (let q = 0; q < 4; q++) kick(bus, t0 + q * beat, 1, { vol: 0.62 });
    clap(bus, t0 + 4 * step, 0.9, { vol: 0.5 }); clap(bus, t0 + 12 * step, 0.9, { vol: 0.5 });
    for (let q = 0; q < 16; q += 2) hat(bus, t0 + q * step, q % 4 === 2 ? 1 : 0.6, { vol: 0.4, pan: (q % 4 - 1) * 0.2 });
    hat(bus, t0 + 14 * step, 1, { vol: 0.5, open: true });
  }
  [2, 4, 6, 8, 10].forEach((t) => whoosh(bus, t - 0.3, 0.5, 0.25, true));
  snareRoll(bus, 23.5, 25.97, 0.55);
};

// ---------- הסגנונות ----------
const R = (arr: [number, number][]) => arr;
const STYLES: Record<string, Style> = {
  // 1. שיר ערש: תיבת נגינה, פד רך, ארפג'יו עדין
  lullaby: { id: 'lullaby', bpm: 64, bars: 8, tonic: 65, scale: MAJOR, prog: [0, 4, 5, 3], seed: 11, rev: { secs: 3.2, wet: 0.7, bright: 0.6 }, dly: { beat: 0.75, fb: 0.4, wet: 0.5 },
    melody: { inst: musicBox, range: [72, 92], rhythms: [R([[0, 4], [4, 4], [8, 6], [14, 2]]), R([[0, 6], [6, 2], [8, 4], [12, 4]]), R([[0, 4], [4, 4], [8, 4], [12, 4]])], vol: 0.6, from: 0, maxStep: 2 },
    arp: { inst: musicBox, vol: 0.28, from: 2, per: 2, pat: [0, 1, 2, 1], oct: 12, rev: 0.6, dly: 0.2 },
    pad: { vol: 0.5, atk: 1.4, rel: 1.8, cut: 1100, from: 1, vib: false, wave: 'triangle' },
    bass: { vol: 0.5, from: 2, pat: [[0, 16, 0]] },
    fx: { riserFrom: 23.5, impactDeep: false, chime: bell } },
  // 2. פולארויד: גיטרה מנוקדת, כפיים וקיק קל
  acoustic: { id: 'acoustic', bpm: 96, bars: 12, tonic: 62, scale: MAJOR, prog: [0, 4, 5, 3], seed: 21, rev: { secs: 1.6, wet: 0.35 },
    melody: { inst: kalimba, range: [69, 88], rhythms: [R([[0, 3], [3, 1], [4, 2], [6, 2], [8, 4], [12, 4]]), R([[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]])], vol: 0.55, from: 2, maxStep: 2 },
    arp: { inst: pluck, vol: 0.32, from: 0, per: 2, pat: [0, 2, 1, 2, 0, 2, 1, 2], oct: 0, rev: 0.2 },
    bass: { vol: 0.55, from: 1, pat: [[0, 6, 0], [8, 6, 0], [12, 4, 2]] },
    pad: { vol: 0.22, atk: 0.8, rel: 1.2, cut: 1200, from: 2, wave: 'triangle' },
    kit: { from: 1, kick: [0, 10], clap: [4, 12], shaker: [0, 2, 4, 6, 8, 10, 12, 14], vol: 0.55 },
    fx: { riserFrom: 24, impactDeep: true, chime: bell } },
  // 3. קולנועי: פסנתר, כינורות, תופי טאיקו, בום
  cinema: { id: 'cinema', bpm: 80, bars: 10, tonic: 57, scale: MINOR, prog: [0, 5, 2, 6], seed: 31, rev: { secs: 3.6, wet: 0.65, bright: 0.45 },
    melody: { inst: piano, range: [64, 84], rhythms: [R([[0, 6], [6, 2], [8, 8]]), R([[0, 4], [4, 4], [8, 4], [12, 4]]), R([[0, 8], [8, 6], [14, 2]])], vol: 0.8, from: 2, maxStep: 2 },
    arp: { inst: piano, vol: 0.42, from: 0, per: 2, pat: [0, 1, 2, 1], oct: 0, rev: 0.45 },
    pad: { vol: 0.55, atk: 1.6, rel: 1.8, cut: 2200, from: 1, vib: true },
    bass: { vol: 0.65, from: 1, pat: [[0, 16, 0]] },
    taiko: [18.0, 18.75, 19.5, 21.0, 21.75, 22.5, 23.25, 24.0, 24.5, 25.0, 25.25, 25.5, 25.75],
    fx: { riserFrom: 22.5, impactDeep: true, chime: bell } },
  // 4. קולאז' חי: אלקטרוני מינימלי, קיק על כל פעמה, ארפג'יו מהיר
  modern: { id: 'modern', bpm: 128, bars: 16, tonic: 60, scale: MAJOR, prog: [0, 4, 5, 3], seed: 41, rev: { secs: 1.4, wet: 0.3 }, dly: { beat: 0.75, fb: 0.35, wet: 0.35 },
    arp: { inst: pluck, vol: 0.36, from: 2, per: 2, pat: [0, 1, 2, 1, 0, 2, 1, 2], oct: 12, rev: 0.25, dly: 0.35 },
    melody: { inst: marimba, range: [72, 91], rhythms: [R([[0, 2], [3, 1], [4, 2], [7, 1], [8, 4], [12, 4]]), R([[0, 3], [3, 3], [6, 2], [8, 8]])], vol: 0.5, from: 6, maxStep: 2 },
    bass: { vol: 0.7, from: 2, pat: [[0, 3, 0], [4, 3, 0], [8, 3, 0], [10, 2, 1], [12, 3, 0]] },
    pad: { vol: 0.25, atk: 0.6, rel: 0.8, cut: 1800, from: 0, wave: 'sawtooth' },
    kit: { from: 2, kick: [0, 4, 8, 12], clap: [4, 12], hat: [2, 6, 10, 14], openHat: [2, 10], vol: 0.62 },
    fx: { riserFrom: 24.2, impactDeep: true, chime: bell } },
  // 5. ריל מהיר: פופ אנרגטי, סנר וקיק חזקים
  energy: { id: 'energy', bpm: 120, bars: 15, tonic: 55, scale: MAJOR, prog: [0, 4, 5, 3], seed: 51, rev: { secs: 1.2, wet: 0.25 }, dly: { beat: 0.75, fb: 0.3, wet: 0.3 },
    arp: { inst: pluck, vol: 0.4, from: 2, per: 2, pat: [0, 2, 1, 2], oct: 12, rev: 0.2, dly: 0.3 },
    melody: { inst: pluck, range: [67, 86], rhythms: [R([[0, 2], [2, 2], [4, 2], [6, 2], [8, 4], [12, 2], [14, 2]]), R([[0, 3], [3, 1], [4, 4], [8, 2], [10, 2], [12, 4]])], vol: 0.55, from: 2, maxStep: 3 },
    pad: { vol: 0.26, atk: 0.4, rel: 0.6, cut: 2600, from: 2, wave: 'sawtooth' },
    bass: { vol: 0.75, from: 2, pat: [[0, 2, 0], [2, 2, 0], [4, 2, 0], [6, 2, 0], [8, 2, 0], [10, 2, 0], [12, 2, 0], [14, 2, 2]] },
    kit: { from: 0, kick: [0, 4, 8, 12], snare: [4, 12], clap: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], openHat: [6, 14], vol: 0.7, half: [12, 20] },
    fx: { riserFrom: 24, impactDeep: true, chime: bell } },
  // 6. פילם וינטג': פסנתר חשמלי, בס הולך, מברשות, רשרוש תקליט
  vintage: { id: 'vintage', bpm: 88, bars: 11, tonic: 53, scale: MAJOR, prog: [0, 5, 1, 4], seven: true, seed: 61, rev: { secs: 2.0, wet: 0.4, bright: 0.35 },
    melody: { inst: vibes, range: [65, 84], rhythms: [R([[0, 3], [3, 1], [4, 4], [8, 2], [10, 2], [12, 4]]), R([[0, 6], [6, 2], [8, 8]])], vol: 0.5, from: 2, maxStep: 2 },
    arp: { inst: epiano, vol: 0.5, from: 0, per: 4, pat: [0, 1, 2, 3], oct: 12, rev: 0.3 },
    bass: { vol: 0.6, from: 1, pat: [[0, 4, 0], [4, 4, 2], [8, 4, 1], [12, 4, 2]] },
    kit: { from: 1, hat: [0, 2, 4, 6, 8, 10, 12, 14], snare: [4, 12], vol: 0.42, swing: 1 },
    pad: { vol: 0.2, atk: 1, rel: 1.4, cut: 1300, from: 3, wave: 'triangle' },
    fx: { riserFrom: 24.3, impactDeep: false, chime: vibes, crackle: true } },
  // 7. חלומי פסטל: פדים, נצנוצים, אין תופים
  dream: { id: 'dream', bpm: 56, bars: 7, tonic: 64, scale: MAJOR, prog: [0, 5, 3, 4], seven: true, seed: 71, rev: { secs: 4.2, wet: 0.85, bright: 0.7 }, dly: { beat: 0.75, fb: 0.5, wet: 0.6 },
    arp: { inst: bell, vol: 0.3, from: 1, per: 3, pat: [0, 1, 2, 3, 2, 1], oct: 12, rev: 0.8, dly: 0.5 },
    melody: { inst: musicBox, range: [76, 96], rhythms: [R([[0, 6], [8, 8]]), R([[0, 4], [6, 6], [12, 4]])], vol: 0.4, from: 2, rev: 0.7, dly: 0.4, maxStep: 2 },
    pad: { vol: 0.65, atk: 1.8, rel: 2.2, cut: 1500, from: 0, vib: true },
    bass: { vol: 0.4, from: 1, pat: [[0, 16, 0]] },
    fx: { riserFrom: 23, impactDeep: false, chime: bell } },
  // 8. יום הולדת: קליבה ומרימבה, כפיים קופצניים
  playful: { id: 'playful', bpm: 104, bars: 13, tonic: 60, scale: MAJOR, prog: [0, 3, 4, 0], seed: 81, rev: { secs: 1.4, wet: 0.3 },
    melody: { inst: marimba, range: [69, 90], rhythms: [R([[0, 2], [2, 2], [4, 2], [6, 2], [8, 4], [12, 4]]), R([[0, 3], [3, 1], [4, 2], [6, 2], [8, 2], [10, 2], [12, 4]])], vol: 0.6, from: 1, maxStep: 3 },
    arp: { inst: kalimba, vol: 0.32, from: 0, per: 2, pat: [0, 2, 1, 2, 0, 2, 1, 2], oct: 12, rev: 0.25 },
    bass: { vol: 0.55, from: 1, pat: [[0, 3, 0], [6, 3, 0], [8, 3, 2], [14, 2, 0]] },
    kit: { from: 1, kick: [0, 8], clap: [4, 12], shaker: [0, 2, 4, 6, 8, 10, 12, 14], hat: [2, 6, 10, 14], vol: 0.5 },
    pad: { vol: 0.2, atk: 0.6, rel: 1, cut: 1500, from: 3, wave: 'triangle' },
    fx: { riserFrom: 24.2, impactDeep: true, chime: bell } },
  // 9. קיר משפחה: פסנתר רגשי וכינורות
  emotional: { id: 'emotional', bpm: 72, bars: 9, tonic: 62, scale: MAJOR, prog: [0, 4, 5, 2, 3, 0, 3, 4], seed: 91, rev: { secs: 3.4, wet: 0.6 },
    melody: { inst: piano, range: [67, 88], rhythms: [R([[0, 6], [6, 2], [8, 4], [12, 4]]), R([[0, 4], [4, 4], [8, 8]]), R([[0, 8], [8, 4], [12, 4]])], vol: 0.85, from: 1, maxStep: 2 },
    arp: { inst: piano, vol: 0.4, from: 0, per: 2, pat: [0, 1, 2, 1], oct: 0, rev: 0.4 },
    pad: { vol: 0.55, atk: 1.8, rel: 1.8, cut: 2000, from: 2, vib: true },
    bass: { vol: 0.6, from: 2, pat: [[0, 16, 0]] },
    taiko: [23.5, 24.1, 24.7, 25.3],
    fx: { riserFrom: 23, impactDeep: true, chime: bell } },
  // 10. חלאקה: חגיגי, תוף יד, פריטה ופעמונים
  festive: { id: 'festive', bpm: 112, bars: 14, tonic: 62, scale: MIXO, prog: [0, 3, 0, 4], seed: 101, rev: { secs: 1.8, wet: 0.35 }, dly: { beat: 0.75, fb: 0.3, wet: 0.3 },
    melody: { inst: oud, range: [66, 86], rhythms: [R([[0, 2], [2, 2], [4, 3], [7, 1], [8, 4], [12, 4]]), R([[0, 3], [3, 1], [4, 2], [6, 2], [8, 4], [12, 2], [14, 2]])], vol: 0.55, from: 1, maxStep: 2 },
    arp: { inst: bell, vol: 0.26, from: 2, per: 4, pat: [0, 1, 2, 1], oct: 12, rev: 0.4, dly: 0.2 },
    bass: { vol: 0.55, from: 1, pat: [[0, 4, 0], [6, 2, 0], [8, 4, 0], [14, 2, 2]] },
    kit: { from: 0, dum: [0, 6, 8], tak: [2, 4, 10, 12, 14], clap: [4, 12], shaker: [0, 2, 4, 6, 8, 10, 12, 14], vol: 0.6 },
    pad: { vol: 0.2, atk: 0.8, rel: 1.2, cut: 1600, from: 2, wave: 'triangle' },
    fx: { riserFrom: 24, impactDeep: true, chime: bell } },
  // ---- סגנונות לתבניות הקינטיות ----
  // 11. קלטת חיה: סינת' פועם, ארפג'יו מהיר, קיק בארבע על הרצפה אחרי בנייה
  pulse: { id: 'pulse', bpm: 120, bars: 15, tonic: 57, scale: MINOR, prog: [0, 5, 3, 4], seed: 111, rev: { secs: 1.8, wet: 0.35, bright: 0.55 }, dly: { beat: 0.75, fb: 0.38, wet: 0.35 },
    pad: { vol: 0.32, atk: 1.2, rel: 1.4, cut: 1500, from: 0, wave: 'sawtooth' },
    arp: { inst: pluck, vol: 0.36, from: 1, per: 2, pat: [0, 1, 2, 1, 2, 1, 0, 1], oct: 12, rev: 0.3, dly: 0.35 },
    bass: { vol: 0.7, from: 4, pat: [[0, 2, 0], [2, 2, 0], [4, 2, 0], [6, 2, 0], [8, 2, 0], [10, 2, 0], [12, 2, 0], [14, 2, 2]] },
    melody: { inst: vibes, range: [69, 89], rhythms: [R([[0, 3], [3, 1], [4, 4], [8, 2], [10, 2], [12, 4]]), R([[0, 2], [2, 2], [4, 2], [8, 6], [14, 2]])], vol: 0.45, from: 6, rev: 0.4, dly: 0.3, maxStep: 2 },
    kit: { from: 4, kick: [0, 4, 8, 12], clap: [4, 12], hat: [2, 6, 10, 14], openHat: [14], vol: 0.62 },
    fx: { riserFrom: 22.8, impactDeep: true, chime: bell } },
  // 12. סגול קינטי: סינת'ווייב, בס קופצני, תוף סנר חזק
  neon: { id: 'neon', bpm: 128, bars: 16, tonic: 60, scale: MINOR, prog: [0, 5, 2, 6], seed: 121, rev: { secs: 1.5, wet: 0.3, bright: 0.6 }, dly: { beat: 0.75, fb: 0.4, wet: 0.4 },
    pad: { vol: 0.3, atk: 0.9, rel: 1.2, cut: 1900, from: 0, wave: 'sawtooth' },
    arp: { inst: pluck, vol: 0.38, from: 2, per: 2, pat: [0, 2, 1, 2, 0, 2, 1, 2], oct: 12, rev: 0.28, dly: 0.4 },
    bass: { vol: 0.72, from: 3, pat: [[0, 3, 0], [4, 3, 0], [8, 3, 0], [10, 2, 2], [12, 3, 0]] },
    melody: { inst: bell, range: [72, 91], rhythms: [R([[0, 2], [2, 2], [4, 3], [7, 1], [8, 4], [12, 4]]), R([[0, 4], [4, 4], [8, 2], [10, 2], [12, 4]])], vol: 0.4, from: 6, rev: 0.5, dly: 0.4, maxStep: 2 },
    kit: { from: 3, kick: [0, 4, 8, 12], snare: [4, 12], clap: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], openHat: [6, 14], vol: 0.66 },
    fx: { riserFrom: 23.5, impactDeep: true, chime: bell } },
  // 13. זהב על שחור: קולנועי מתוח, פסנתר, נבל בס עמוק ותופי טאיקו
  tension: { id: 'tension', bpm: 96, bars: 12, tonic: 55, scale: MINOR, prog: [0, 5, 3, 6], seed: 131, rev: { secs: 3.0, wet: 0.55, bright: 0.45 },
    pad: { vol: 0.5, atk: 1.4, rel: 1.6, cut: 1800, from: 0, vib: true },
    arp: { inst: piano, vol: 0.34, from: 1, per: 2, pat: [0, 1, 2, 1], oct: 0, rev: 0.4 },
    bass: { vol: 0.62, from: 2, pat: [[0, 16, 0]] },
    melody: { inst: piano, range: [62, 82], rhythms: [R([[0, 6], [6, 2], [8, 8]]), R([[0, 4], [4, 4], [8, 4], [12, 4]])], vol: 0.65, from: 4, maxStep: 2 },
    kit: { from: 6, kick: [0, 10], snare: [12], vol: 0.45 },
    taiko: [16.5, 17.5, 18.5, 19.5, 20.5, 21.0, 21.5, 22.0, 22.5, 23.0, 23.25, 23.5, 23.75, 24.25, 24.75, 25.25, 25.5, 25.75],
    fx: { riserFrom: 22.0, impactDeep: true, chime: bell } },
  // 14. ורוד אבקה: פעמונים רכים, ויברפון, שייקר, מתוק ובהיר
  glass: { id: 'glass', bpm: 104, bars: 13, tonic: 62, scale: MAJOR, prog: [0, 4, 5, 3], seed: 141, rev: { secs: 2.6, wet: 0.55, bright: 0.65 }, dly: { beat: 0.75, fb: 0.4, wet: 0.45 },
    pad: { vol: 0.34, atk: 1.2, rel: 1.6, cut: 1500, from: 0, wave: 'triangle' },
    arp: { inst: bell, vol: 0.28, from: 1, per: 2, pat: [0, 1, 2, 1, 2, 1], oct: 12, rev: 0.6, dly: 0.4 },
    bass: { vol: 0.5, from: 2, pat: [[0, 6, 0], [8, 6, 0], [14, 2, 2]] },
    melody: { inst: vibes, range: [72, 93], rhythms: [R([[0, 4], [4, 2], [6, 2], [8, 8]]), R([[0, 3], [3, 1], [4, 4], [8, 4], [12, 4]])], vol: 0.5, from: 3, rev: 0.5, dly: 0.35, maxStep: 2 },
    kit: { from: 3, kick: [0, 8], shaker: [0, 2, 4, 6, 8, 10, 12, 14], clap: [4, 12], vol: 0.4 },
    fx: { riserFrom: 23.5, impactDeep: false, chime: bell } },
  // 15. ים עמוק: פסנתר חשמלי, חצי זמן, בס עגול ואוויר
  sleek: { id: 'sleek', bpm: 112, bars: 14, tonic: 59, scale: MINOR, prog: [0, 3, 5, 4], seven: true, seed: 151, rev: { secs: 2.4, wet: 0.45, bright: 0.5 }, dly: { beat: 0.75, fb: 0.35, wet: 0.35 },
    pad: { vol: 0.3, atk: 1.2, rel: 1.4, cut: 1400, from: 0, wave: 'triangle' },
    arp: { inst: epiano, vol: 0.46, from: 0, per: 4, pat: [0, 1, 2, 3], oct: 12, rev: 0.4, dly: 0.2 },
    bass: { vol: 0.62, from: 2, pat: [[0, 6, 0], [6, 2, 0], [8, 6, 1], [14, 2, 0]] },
    melody: { inst: pluck, range: [67, 88], rhythms: [R([[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]]), R([[0, 3], [3, 1], [4, 2], [6, 2], [8, 8]])], vol: 0.45, from: 5, rev: 0.4, dly: 0.35, maxStep: 2 },
    kit: { from: 3, kick: [0, 7, 10], snare: [8], clap: [8], hat: [0, 2, 4, 6, 8, 10, 12, 14], vol: 0.48, half: [14, 22] },
    fx: { riserFrom: 23.3, impactDeep: true, chime: vibes } },
  // 16. ברונזה: פסנתר חם, מיתרים, תופים רכים, אלגנטי
  gold: { id: 'gold', bpm: 88, bars: 11, tonic: 62, scale: MAJOR, prog: [0, 5, 3, 4], seed: 161, rev: { secs: 3.0, wet: 0.5, bright: 0.5 },
    pad: { vol: 0.5, atk: 1.6, rel: 1.8, cut: 2000, from: 0, vib: true },
    arp: { inst: piano, vol: 0.34, from: 0, per: 2, pat: [0, 1, 2, 1], oct: 0, rev: 0.4 },
    bass: { vol: 0.55, from: 2, pat: [[0, 8, 0], [8, 6, 0], [14, 2, 2]] },
    melody: { inst: piano, range: [67, 88], rhythms: [R([[0, 6], [6, 2], [8, 4], [12, 4]]), R([[0, 4], [4, 4], [8, 8]])], vol: 0.8, from: 2, maxStep: 2 },
    kit: { from: 3, kick: [0, 8], clap: [4, 12], shaker: [0, 2, 4, 6, 8, 10, 12, 14], vol: 0.4 },
    fx: { riserFrom: 23.2, impactDeep: true, chime: bell } },
  // ---------- משפחת אינסטגרם ----------
  // 17. עצור את הזמן: תקתוק מואץ, השתקה, דופק לב וקליק, ואז פסנתר חם
  freeze: { id: 'freeze', bpm: 120, bars: 15, tonic: 57, scale: MINOR, prog: [0, 5, 3, 4], seed: 171, rev: { secs: 2.8, wet: 0.5, bright: 0.5 }, dly: { beat: 0.75, fb: 0.38, wet: 0.3 },
    pad: { vol: 0.3, atk: 1.2, rel: 1.4, cut: 1400, from: 0, wave: 'sawtooth' },
    arp: { inst: pluck, vol: 0.28, from: 1, to: 7, per: 2, pat: [0, 1, 2, 1, 2, 1, 0, 1], oct: 12, rev: 0.3, dly: 0.35 },
    bass: { vol: 0.62, from: 2, to: 7, pat: [[0, 2, 0], [2, 2, 0], [4, 2, 0], [6, 2, 0], [8, 2, 0], [10, 2, 0], [12, 2, 0], [14, 2, 2]] },
    melody: { inst: piano, range: [64, 86], rhythms: [R([[0, 6], [6, 2], [8, 4], [12, 4]]), R([[0, 4], [4, 4], [8, 8]]), R([[0, 8], [8, 4], [12, 4]])], vol: 0.5, from: 8, rev: 0.55, dly: 0.25, maxStep: 2 },
    kit: { from: 3, to: 7, kick: [0, 4, 8, 12], clap: [4, 12], hat: [2, 6, 10, 14], openHat: [14], vol: 0.6 },
    mute: [[FREEZE.at, FREEZE.at + FREEZE.openEnd - 0.05, 0.5]], custom: freezeCustom, raw: freezeRaw,
    fx: { riserFrom: 23.5, impactDeep: true, chime: bell } },
  // 18. מנהרת הזכרונות: סינת'ווייב דוהר, שאגות אוויר, הפסקה בהבזק ואז פעמונים
  warp: { id: 'warp', bpm: 120, bars: 15, tonic: 52, scale: MINOR, prog: [0, 5, 2, 6], seed: 181, rev: { secs: 2.0, wet: 0.35, bright: 0.6 }, dly: { beat: 0.75, fb: 0.4, wet: 0.4 },
    pad: { vol: 0.3, atk: 1.0, rel: 1.4, cut: 1700, from: 0, wave: 'sawtooth' },
    arp: { inst: pluck, vol: 0.36, from: 1, to: 10, per: 2, pat: [0, 2, 1, 2, 0, 2, 1, 2], oct: 12, rev: 0.28, dly: 0.4 },
    bass: { vol: 0.7, from: 2, to: 10, pat: [[0, 2, 0], [2, 2, 0], [4, 2, 0], [6, 2, 0], [8, 2, 0], [10, 2, 0], [12, 2, 0], [14, 2, 2]] },
    melody: { inst: bell, range: [72, 94], rhythms: [R([[0, 2], [2, 2], [4, 4], [8, 4], [12, 4]]), R([[0, 4], [4, 4], [8, 2], [10, 2], [12, 4]])], vol: 0.42, from: 10, rev: 0.55, dly: 0.4, maxStep: 2 },
    kit: { from: 2, to: 10, kick: [0, 4, 8, 12], clap: [4, 12], hat: [2, 6, 10, 14], openHat: [6, 14], vol: 0.62 },
    mute: [[19.95, 20.42, 0.12]], custom: warpCustom,
    fx: { riserFrom: 23.5, impactDeep: true, chime: bell } },
  // 19. קליידוסקופ: סולם פריגי דומיננטי היפנוטי, תופי דום-טק ואחר כך ירידה כבדה
  kaleido: { id: 'kaleido', bpm: 120, bars: 15, tonic: 50, scale: PHRYG, prog: [0, 1, 0, 5], seed: 191, rev: { secs: 2.4, wet: 0.45, bright: 0.6 }, dly: { beat: 0.75, fb: 0.42, wet: 0.45 },
    pad: { vol: 0.26, atk: 1.4, rel: 1.6, cut: 1500, from: 0, wave: 'sawtooth' },
    arp: { inst: vibes, vol: 0.34, from: 0, to: 6, per: 2, pat: [0, 1, 2, 3, 4, 5, 4, 3], oct: 12, rev: 0.4, dly: 0.45 },
    melody: { inst: bell, range: [69, 93], rhythms: [R([[0, 2], [2, 2], [4, 3], [7, 1], [8, 4], [12, 4]]), R([[0, 4], [4, 4], [8, 2], [10, 2], [12, 4]])], vol: 0.42, from: 6, rev: 0.5, dly: 0.4, maxStep: 2 },
    bass: { vol: 0.7, from: 6, to: 12, pat: [[0, 3, 0], [4, 3, 0], [8, 3, 0], [10, 2, 2], [12, 3, 0]] },
    kit: { from: 1, to: 6, dum: [0, 6, 10], tak: [4, 12, 14], shaker: [0, 2, 4, 6, 8, 10, 12, 14], vol: 0.55 },
    mute: [[11.82, 11.99, 0.02]], custom: kaleidoCustom,
    fx: { riserFrom: 23.5, impactDeep: true, chime: bell } },
  // ---------- סגנון רך והרמוני: סולם מז'ורי, אקורדים פשוטים, פסנתר וקלימבה, בלי רעש ובלי חדות ----------
  harmony: { id: 'harmony', bpm: 120, bars: 15, tonic: 60, scale: MAJOR, prog: [0, 5, 3, 4], seed: 211, lp: 4800, rev: { secs: 2.6, wet: 0.42, bright: 0.3 }, dly: { beat: 0.75, fb: 0.25, wet: 0.14 },
    pad: { vol: 0.32, atk: 1.6, rel: 2.0, cut: 1000, from: 0, wave: 'triangle' },
    melody: { inst: piano, range: [64, 81], rhythms: [R([[0, 6], [6, 2], [8, 4], [12, 4]]), R([[0, 4], [4, 4], [8, 6], [14, 2]]), R([[0, 8], [8, 4], [12, 4]])], vol: 0.5, from: 1, rev: 0.5, dly: 0.15, maxStep: 2 },
    arp: { inst: kalimba, vol: 0.24, from: 2, per: 2, pat: [0, 1, 2, 1, 2, 1, 0, 1], oct: 0, rev: 0.4, dly: 0.2 },
    bass: { vol: 0.5, from: 1, pat: [[0, 6, 0], [8, 6, 0]] },
    kit: { from: 1, kick: [0, 8], shaker: [4, 12], vol: 0.35 },
    fx: { riserFrom: 99, impactDeep: false, chime: musicBox, soft: true } },
};

export const MUSIC_IDS = Object.keys(STYLES);

/** תיקוני עוצמה לכל שכבה, נמדדו אוטומטית כך שהמנגינה בולטת על פני הליווי */
const TRIM: Record<string, Record<string, number>> = {"lullaby": {"melody": 0.807, "arp": 0.894, "pad": 0.505, "bass": 0.104}, "acoustic": {"melody": 0.687, "arp": 3.297, "pad": 1.191, "bass": 0.208, "kit": 1.354}, "cinema": {"melody": 0.516, "arp": 0.617, "pad": 0.709, "bass": 0.186, "kit": 0.299}, "modern": {"melody": 0.752, "arp": 3.295, "pad": 1.237, "bass": 0.183, "kit": 0.812}, "energy": {"melody": 1.846, "arp": 2.418, "pad": 1.262, "bass": 0.167, "kit": 0.871}, "vintage": {"melody": 0.652, "arp": 0.893, "pad": 1.156, "bass": 0.187, "kit": 4.571}, "dream": {"melody": 1.044, "arp": 1.046, "pad": 0.627, "bass": 0.155}, "playful": {"melody": 0.767, "arp": 1.039, "pad": 1.294, "bass": 0.239, "kit": 1.34}, "emotional": {"melody": 0.612, "arp": 0.667, "pad": 0.646, "bass": 0.19, "kit": 0.285}, "festive": {"melody": 2.572, "arp": 1.033, "pad": 1.35, "bass": 0.222, "kit": 0.751}, "pulse": {"melody": 0.48, "arp": 2.631, "pad": 1.167, "bass": 0.172, "kit": 0.956}, "neon": {"melody": 0.508, "arp": 2.422, "pad": 1.191, "bass": 0.181, "kit": 1.12}, "tension": {"melody": 0.576, "arp": 0.575, "pad": 0.731, "bass": 0.188, "kit": 0.205}, "glass": {"melody": 0.548, "arp": 0.668, "pad": 0.857, "bass": 0.221, "kit": 1.055}, "sleek": {"melody": 2.028, "arp": 0.811, "pad": 0.835, "bass": 0.184, "kit": 1.021}, "gold": {"melody": 0.815, "arp": 0.626, "pad": 0.758, "bass": 0.197, "kit": 0.968}, "freeze": {"melody": 0.628, "arp": 3.85, "pad": 1.238, "bass": 0.195, "kit": 1.045}, "warp": {"melody": 0.512, "arp": 2.916, "pad": 1.195, "bass": 0.183, "kit": 1.046}, "kaleido": {"melody": 0.561, "arp": 0.862, "pad": 1.45, "bass": 0.18, "kit": 1.192}, "harmony": {"melody": 0.599, "arp": 0.838, "pad": 0.862, "bass": 0.213, "kit": 0.857}};

/** מרנדר פס קול של 30 שניות (סטריאו). לוקח כמה שניות, ולכן יש להפעיל אותו פעם אחת ולשמור במטמון */
export async function renderMusic(id: string, only?: string, trim?: Record<string, number>): Promise<AudioBuffer> {
  const st = STYLES[id] ?? STYLES.lullaby;
  const ctx = new OfflineAudioContext(2, SR * MUSIC_SECONDS, SR);
  composeStyle(ctx, st, only, trim ?? TRIM[id]);
  const buf = await ctx.startRendering();
  if (only) return buf;
  // נרמול: עוצמה נעימה וללא חיתוך
  let peak = 0, sum = 0, n = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += 7) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; n++; } }
  const rms = Math.sqrt(sum / Math.max(1, n));
  const gain = Math.min(0.93 / Math.max(peak, 1e-6), 0.14 / Math.max(rms, 1e-6));
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * gain * 1.1) * 0.95; }
  return buf;
}

const cache = new Map<string, Promise<AudioBuffer>>();
export function getMusic(id: string): Promise<AudioBuffer> {
  let p = cache.get(id);
  if (!p) { p = renderMusic(id); cache.set(id, p); }
  return p;
}

export function bufferToWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels, len = buf.length, out = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, len * ch * 2, true);
  const chs = Array.from({ length: ch }, (_, c) => buf.getChannelData(c)); let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const s = clamp(chs[c][i], -1, 1); out.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
  return new Blob([out.buffer], { type: 'audio/wav' });
}
