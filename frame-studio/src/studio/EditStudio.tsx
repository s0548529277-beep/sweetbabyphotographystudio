import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ClipboardCopy, ClipboardPaste, Download, ImagePlus, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { db, getKV, setKV } from '../lib/db';
import {
  HSL_BANDS, STARTER_LOOKS, curveIsIdentity, defaultParams, identityCurve, isNeutral, makeProcessor, normalizeParams, buildCurveTable,
  type CurvePoint, type EditParams, type Lut,
} from '../lib/editCore';
import { MY_LOOKS_GROUP, bundleOfAsset, deleteLook, importCubeFiles, isBundleAsset, lutOfAsset, resolveLook, styleLookId } from '../lib/looks';
import { SAMPLE_SIZE, chooseStyle, rawFeatures } from '../lib/styleCore';
import { decodeSquare, decodeToImageData, imageDataToBlob, scaleImageData, type Decoded } from '../lib/studioImage';
import { download, dropUrl, prepareImage, thumbUrl, uid, useBlobUrl } from '../lib/images';
import type { LookAsset, Photo, SavedPreset } from '../lib/types';
import { Chip, Empty, useToast } from '../components/ui';

interface Item { id: string; name: string; photo?: Photo; blob?: Blob }
type Tab = 'looks' | 'light' | 'color' | 'curve' | 'fx';
const TABS: { k: Tab; l: string }[] = [{ k: 'looks', l: 'לוקים' }, { k: 'light', l: 'אור' }, { k: 'color', l: 'צבע' }, { k: 'curve', l: 'עקומה' }, { k: 'fx', l: 'פרטים' }];
const PREVIEW_SIDE = 1100;

function Slider({ label, value, min, max, step = 1, def = 0, onChange, fmt }: {
  label: string; value: number; min: number; max: number; step?: number; def?: number; onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  return (
    <div className="mb-3">
      <div className="mb-0.5 flex items-center justify-between text-xs">
        <button type="button" className="text-ink/80 hover:text-ink" title="לחיצה כפולה מאפסת" onDoubleClick={() => onChange(def)}>{label}</button>
        <span className={`tabular-nums ${value === def ? 'text-muted' : 'font-semibold text-brand'}`} dir="ltr">{fmt ? fmt(value) : value}</span>
      </div>
      <input type="range" dir="ltr" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} onDoubleClick={() => onChange(def)} className="h-1.5 w-full cursor-pointer accent-[rgb(var(--brand))]" />
    </div>
  );
}

function CurveEditor({ points, onChange }: { points: CurvePoint[]; onChange: (p: CurvePoint[]) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const S = 200;
  const table = useMemo(() => buildCurveTable(points), [points]);
  const path = useMemo(() => Array.from(table).map((v, i) => `${i === 0 ? 'M' : 'L'}${(i / 255) * S},${S - v * S}`).join(' '), [table]);
  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)) };
  };
  const down = (e: React.PointerEvent) => {
    const p = pos(e);
    let near = -1, best = 0.07;
    points.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < best) { best = d; near = i; } });
    if (near < 0) {
      const next = [...points, p].sort((a, b) => a.x - b.x);
      onChange(next);
      near = next.findIndex((q) => q === p);
    }
    drag.current = near;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const i = drag.current;
    if (i == null) return;
    const p = pos(e);
    const next = points.map((q) => ({ ...q }));
    const last = next.length - 1;
    const lo = i === 0 ? 0 : next[i - 1].x + 0.02, hi = i === last ? 1 : next[i + 1].x - 0.02;
    next[i] = { x: i === 0 ? 0 : i === last ? 1 : Math.min(hi, Math.max(lo, p.x)), y: p.y };
    onChange(next);
  };
  const up = () => { drag.current = null; };
  const dbl = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height;
    const i = points.findIndex((q, k) => k > 0 && k < points.length - 1 && Math.hypot(q.x - x, q.y - y) < 0.07);
    if (i > 0) onChange(points.filter((_, k) => k !== i));
  };
  return (
    <div>
      <svg ref={ref} viewBox={`0 0 ${S} ${S}`} className="aspect-square w-full touch-none rounded-xl bg-bg" onPointerDown={down} onPointerMove={move} onPointerUp={up} onDoubleClick={dbl} style={{ cursor: 'crosshair', direction: 'ltr' }}>
        {[0.25, 0.5, 0.75].map((g) => <g key={g}><line x1={g * S} y1={0} x2={g * S} y2={S} stroke="rgb(var(--line))" /><line x1={0} y1={g * S} x2={S} y2={g * S} stroke="rgb(var(--line))" /></g>)}
        <line x1={0} y1={S} x2={S} y2={0} stroke="rgb(var(--line))" strokeDasharray="4 4" />
        <path d={path} fill="none" stroke="rgb(var(--brand))" strokeWidth={2} />
        {points.map((q, i) => <circle key={i} cx={q.x * S} cy={S - q.y * S} r={5} fill="rgb(var(--surface))" stroke="rgb(var(--accent))" strokeWidth={2} />)}
      </svg>
      <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
        <span>לחיצה מוסיפה נקודה, גרירה משנה, לחיצה כפולה מוחקת</span>
        <button className="btn btn-ghost btn-sm" onClick={() => onChange(identityCurve())} disabled={curveIsIdentity(points)}>איפוס</button>
      </div>
    </div>
  );
}

function LookThumb({ small, params, lut, label, active, onClick, onDelete }: {
  small: Decoded | null; params: EditParams; lut: Lut | null; label: string; active: boolean; onClick: () => void; onDelete?: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !small) return;
    c.width = small.w; c.height = small.h;
    const out = new ImageData(small.w, small.h);
    makeProcessor(params, lut)(small.data.data, out.data, small.w, small.h);
    c.getContext('2d')!.putImageData(out, 0, 0);
  }, [small, params, lut]);
  return (
    <div className="group relative">
      <button onClick={onClick} className={`block w-full overflow-hidden rounded-lg border-2 text-start ${active ? 'border-accent' : 'border-transparent hover:border-line'}`}>
        <canvas ref={ref} className="block aspect-[4/3] w-full bg-bg object-cover" />
        <span className="block truncate bg-surface px-1.5 py-1 text-[11px]" dir="auto">{label}</span>
      </button>
      {onDelete && <button onClick={onDelete} title="מחיקת הלוק" className="absolute left-1 top-1 hidden rounded-full bg-ink/60 p-1 text-white group-hover:block"><Trash2 size={11} /></button>}
    </div>
  );
}

function StripThumb({ item, active, picked, edited, onOpen, onPick }: { item: Item; active: boolean; picked: boolean; edited: boolean; onOpen: () => void; onPick: () => void }) {
  const looseUrl = useBlobUrl(item.photo ? undefined : item.blob);
  const url = item.photo ? thumbUrl(item.photo) : looseUrl;
  return (
    <div className={`relative shrink-0 overflow-hidden rounded-lg border-2 ${active ? 'border-accent' : 'border-transparent'}`}>
      <button onClick={onOpen} className="block"><img src={url} alt={item.name} className="aspect-square w-[88px] object-cover" /></button>
      <button onClick={onPick} className={`absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full border text-white ${picked ? 'border-accent bg-accent' : 'border-white/80 bg-ink/30'}`} title="סימון לעריכה בקבוצה">{picked && <Check size={12} />}</button>
      {edited && <span className="absolute bottom-1 left-1 rounded bg-good px-1 text-[9px] text-white">נערך</span>}
    </div>
  );
}

export default function EditStudio() {
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const clients = useLiveQuery(() => db.clients.filter((c) => !c.lead).toArray(), []) ?? [];
  const lookAssets = useLiveQuery(() => db.looks.toArray(), []) ?? [];
  const presets = useLiveQuery(() => getKV<SavedPreset[]>('editPresets', []), []) ?? [];
  const clientId = sp.get('client') ?? '';
  const allPhotos = useLiveQuery(() => (clientId ? db.photos.where('clientId').equals(clientId).sortBy('order') : Promise.resolve([] as Photo[])), [clientId]) ?? [];
  const [onlyPicked, setOnlyPicked] = useState(true);
  const [loose, setLoose] = useState<Item[]>([]);

  const picks = allPhotos.filter((p) => p.heart || (!allPhotos.some((x) => x.heart) && p.inSelection));
  const shownPhotos = onlyPicked && picks.length ? picks : allPhotos.filter((p) => p.cull !== 'reject');
  const items = useMemo<Item[]>(() => [...shownPhotos.map((p) => ({ id: p.id, name: p.name, photo: p })), ...loose], [shownPhotos, loose]);

  const [curId, setCurId] = useState<string>('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [paramsMap, setParamsMap] = useState<Record<string, EditParams>>({});
  const [tab, setTab] = useState<Tab>('looks');
  const [band, setBand] = useState(0);
  const [compare, setCompare] = useState<'after' | 'before' | 'split'>('after');
  const [split, setSplit] = useState(50);
  const [clip, setClip] = useState<EditParams | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [presetName, setPresetName] = useState('');
  const [tick, setTick] = useState(0);

  const srcRef = useRef<Decoded | null>(null);
  const [small, setSmall] = useState<Decoded | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cubeRef = useRef<HTMLInputElement>(null);

  const cur = items.find((i) => i.id === curId) ?? items[0];
  const curKey = cur ? cur.id : '';
  useEffect(() => { if (cur && cur.id !== curId) setCurId(cur.id); }, [cur, curId]);

  // הגדרות התחלתיות לכל תמונה (מהמסד, או ברירת מחדל)
  useEffect(() => {
    setParamsMap((m) => {
      let changed = false;
      const next = { ...m };
      for (const it of items) if (!next[it.id]) { next[it.id] = normalizeParams(it.photo?.editParams); changed = true; }
      return changed ? next : m;
    });
  }, [items]);

  const params = (cur && paramsMap[cur.id]) || defaultParams();
  const asset: LookAsset | undefined = params.look ? lookAssets.find((a) => a.id === params.look!.split('#')[0]) : undefined;
  const lut = useMemo(() => resolveLook(lookAssets, params.look), [lookAssets, params.look]);
  const effective = useMemo<EditParams>(() => (params.look && !lut ? { ...params, look: null } : params), [params, lut]);

  // פענוח התמונה הנוכחית
  const srcKey = cur ? (cur.photo ? `${cur.photo.id}:${cur.photo.edited ? 'e' : 'r'}:${cur.photo.w}` : cur.id) : '';
  useEffect(() => {
    let dead = false;
    if (!cur) { srcRef.current = null; setSmall(null); return; }
    (async () => {
      const p = cur.photo;
      const blob = p ? (p.edited && p.original ? p.original : p.preview) : cur.blob!;
      try {
        const d = await decodeToImageData(blob, PREVIEW_SIDE);
        if (dead) return;
        srcRef.current = d;
        setSmall(scaleImageData(d, 110));
        setTick((t) => t + 1);
      } catch (e) { console.warn('פענוח נכשל', e); }
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcKey]);

  // ציור
  const paramsKey = JSON.stringify(effective);
  useEffect(() => {
    const src = srcRef.current, c = canvasRef.current;
    if (!src || !c) return;
    const id = requestAnimationFrame(() => {
      c.width = src.w; c.height = src.h;
      const ctx = c.getContext('2d')!;
      if (compare === 'before') { ctx.putImageData(src.data, 0, 0); return; }
      const out = new ImageData(src.w, src.h);
      makeProcessor(effective, lut)(src.data.data, out.data, src.w, src.h);
      if (compare === 'after') { ctx.putImageData(out, 0, 0); return; }
      ctx.putImageData(out, 0, 0);
      const cut = Math.round((src.w * split) / 100);
      ctx.putImageData(src.data, 0, 0, 0, 0, cut, src.h);
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.fillRect(cut - 1, 0, 2, src.h);
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, paramsKey, lut, compare, split]);

  // שמירה אוטומטית של הגדרות לתמונות של לקוחה
  const saveTimer = useRef<number>();
  function persist(id: string, p: EditParams) {
    const it = items.find((i) => i.id === id);
    if (it?.photo) db.photos.update(id, { editParams: p }).catch(() => undefined);
  }
  function setParams(patch: Partial<EditParams> | ((p: EditParams) => EditParams)) {
    if (!cur) return;
    const id = cur.id;
    setParamsMap((m) => {
      const base = m[id] ?? defaultParams();
      const next = typeof patch === 'function' ? patch(base) : { ...base, ...patch };
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => persist(id, next), 600);
      return { ...m, [id]: next };
    });
  }
  const setHsl = (k: 'h' | 's' | 'l', v: number) => setParams((p) => ({ ...p, hsl: { ...p.hsl, [k]: p.hsl[k].map((x, i) => (i === band ? v : x)) } }));

  function setMany(ids: string[], p: EditParams) {
    setParamsMap((m) => { const n = { ...m }; for (const id of ids) n[id] = normalizeParams(p); return n; });
    for (const id of ids) persist(id, normalizeParams(p));
  }
  const targets = () => (sel.size ? [...sel] : cur ? [cur.id] : []);

  async function onLoose(files: FileList | null) {
    if (!files?.length) return;
    const add: Item[] = [...files].filter((f) => f.type.startsWith('image/')).map((f) => ({ id: uid('lo'), name: f.name, blob: f }));
    setLoose((l) => [...l, ...add]);
    if (add.length) setCurId(add[0].id);
    toast(`${add.length} תמונות נוספו לעריכה. הן לא נשמרות בלקוחה, וההורדה תהיה לקובץ.`);
  }

  async function onCube(files: FileList | null) {
    if (!files?.length) return;
    const r = await importCubeFiles([...files]);
    toast(r.ok ? `נטענו ${r.ok} לוקים` + (r.bad.length ? `, ${r.bad.length} נכשלו` : '') : `לא נטען אף לוק. ${r.bad[0] ?? ''}`, r.ok ? 'ok' : 'bad');
  }

  async function savePreset() {
    const name = presetName.trim();
    if (!name) return;
    const list = await getKV<SavedPreset[]>('editPresets', []);
    await setKV('editPresets', [...list, { id: uid('pr'), name, params: { ...params, look: params.look } }]);
    setPresetName('');
    toast('הפריסט נשמר');
  }

  async function exportOne(it: Item, p: EditParams, lutOf: Lut | null): Promise<{ blob: Blob; name: string }> {
    const srcBlob = it.photo ? (it.photo.original ?? it.photo.preview) : it.blob!;
    const full = await decodeToImageData(srcBlob, 4600);
    const out = new ImageData(full.w, full.h);
    makeProcessor(p, lutOf)(full.data.data, out.data, full.w, full.h);
    return { blob: await imageDataToBlob(out, 'image/jpeg', 0.93), name: it.name.replace(/\.[^.]+$/, '') + '-edit.jpg' };
  }

  async function exportSel() {
    const ids = targets();
    if (!ids.length) return;
    setBusy({ done: 0, total: ids.length });
    let n = 0;
    for (const id of ids) {
      const it = items.find((i) => i.id === id);
      if (!it) continue;
      const p = paramsMap[id] ?? defaultParams();
      try {
        const { blob, name } = await exportOne(it, p, resolveLook(lookAssets, p.look));
        if (it.photo) {
          const ph = it.photo;
          const prep = await prepareImage(blob);
          dropUrl(ph.id);
          await db.photos.update(ph.id, {
            original: ph.original ?? ph.preview, // שומרים את המקור הלא-ערוך כדי שאפשר יהיה לחזור ולערוך
            editedBlob: blob, edited: true, thumb: prep.thumb, preview: prep.preview, w: prep.w, h: prep.h, editParams: p,
          });
        } else download(blob, name);
        n++;
      } catch (e) { console.warn('ייצוא נכשל', it.name, e); }
      setBusy({ done: n, total: ids.length });
      await new Promise((r) => setTimeout(r, 0));
    }
    setBusy(null);
    toast(n ? (cur?.photo ? `${n} תמונות נשמרו כערוכות בלקוחה` : `${n} קבצים הורדו`) : 'הייצוא נכשל', n ? 'ok' : 'bad');
  }

  /** מחיל סגנון שנלמד: לכל תמונה נבחר סוג הסצנה שלה לפי המקור, ואז הלוק של אותו סוג */
  async function applyStyle(a: LookAsset, ids: string[]) {
    if (!ids.length) return;
    const b = bundleOfAsset(a);
    setBusy({ done: 0, total: ids.length });
    const used = new Array(b.luts.length).fill(0) as number[];
    let n = 0;
    for (const id of ids) {
      const it = items.find((i) => i.id === id);
      if (!it) continue;
      const blob = it.photo ? (it.photo.edited && it.photo.original ? it.photo.original : it.photo.preview) : it.blob!;
      try {
        const j = chooseStyle(b, rawFeatures(await decodeSquare(blob, SAMPLE_SIZE)));
        used[j]++;
        setMany([id], { ...(paramsMap[id] ?? defaultParams()), look: styleLookId(a.id, j), lookAmount: 100 });
        n++;
      } catch (e) { console.warn('החלת סגנון נכשלה', it.name, e); }
      setBusy({ done: n, total: ids.length });
      await new Promise((r) => setTimeout(r, 0));
    }
    setBusy(null);
    toast(n ? `הסגנון הוחל על ${n} תמונות` + (b.luts.length > 1 ? ` (${used.map((c, j) => `סוג ${j + 1}: ${c}`).join(', ')})` : '') : 'החלת הסגנון נכשלה', n ? 'ok' : 'bad');
  }

  const bundles = useMemo(() => lookAssets.filter(isBundleAsset).sort((x, y) => y.createdAt - x.createdAt), [lookAssets]);
  const groups = useMemo(() => {
    const g: Record<string, LookAsset[]> = {};
    for (const a of lookAssets) if (!isBundleAsset(a)) (g[a.group] ??= []).push(a);
    for (const k of Object.keys(g)) g[k].sort((x, y) => x.name.localeCompare(y.name, 'en', { numeric: true }));
    return g;
  }, [lookAssets]);

  const neutral = isNeutral(params);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="h-display text-xl font-semibold">סטודיו עריכה</h2>
          <p className="mt-0.5 text-sm text-muted">עריכת צבע ואור בדפדפן, עם הלוקים שלך. העריכה לא פוגעת במקור.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input !w-auto min-w-[160px]" value={clientId} onChange={(e) => { const v = e.target.value; if (v) sp.set('client', v); else sp.delete('client'); setSp(sp, { replace: true }); setCurId(''); setSel(new Set()); }}>
            <option value="">בחרי לקוחה…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {clientId && picks.length > 0 && (
            <button className="btn btn-outline btn-sm" onClick={() => setOnlyPicked((v) => !v)}>{onlyPicked ? `רק הנבחרות (${picks.length})` : 'כל התמונות'}</button>
          )}
          <input ref={fileRef} type="file" multiple accept="image/*" hidden onChange={(e) => { onLoose(e.target.files); e.target.value = ''; }} />
          <button className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()}><ImagePlus size={14} /> תמונות מהמחשב</button>
        </div>
      </div>

      {!items.length ? (
        <Empty icon="🎞️" title="בחרי לקוחה או העלי תמונות" sub="אפשר לערוך את התמונות של לקוחה (הן נשמרות בתוכה כערוכות), או תמונות חופשיות מהמחשב (הן יורדות כקבצים)." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[104px_minmax(0,1fr)_340px]">
          {/* פס תמונות */}
          <div className="scroll-thin flex gap-2 overflow-x-auto pb-1 lg:max-h-[74vh] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
            {items.map((it) => (
              <StripThumb key={it.id} item={it} active={it.id === curId} picked={sel.has(it.id)} edited={!!it.photo?.edited}
                onOpen={() => setCurId(it.id)}
                onPick={() => setSel((s) => { const n = new Set(s); if (n.has(it.id)) n.delete(it.id); else n.add(it.id); return n; })} />
            ))}
          </div>

          {/* התמונה */}
          <div className="min-w-0">
            <div className="card relative flex min-h-[320px] items-center justify-center overflow-hidden bg-ink/5 p-2">
              <canvas ref={canvasRef} className="max-h-[66vh] w-auto max-w-full rounded-lg" />
              {!srcRef.current && <span className="absolute text-sm text-muted">טוענת…</span>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="flex gap-1 rounded-full bg-ink/5 p-1">
                {([['after', 'אחרי'], ['before', 'לפני'], ['split', 'מפוצל']] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setCompare(k)} className={`rounded-full px-3 py-1 text-xs font-medium ${compare === k ? 'bg-surface shadow-soft' : 'text-muted'}`}>{l}</button>
                ))}
              </div>
              {compare === 'split' && <input type="range" dir="ltr" min={5} max={95} value={split} onChange={(e) => setSplit(Number(e.target.value))} className="w-32 accent-[rgb(var(--brand))]" aria-label="מיקום החלוקה" />}
              <span className="text-xs text-muted">{cur?.name}</span>
              <div className="mr-auto flex flex-wrap gap-2">
                <button className="btn btn-ghost btn-sm" disabled={neutral} onClick={() => setParams(defaultParams())}><RotateCcw size={14} /> איפוס</button>
                <button className="btn btn-outline btn-sm" onClick={() => { setClip(params); toast('ההגדרות הועתקו'); }}><ClipboardCopy size={14} /> העתקה</button>
                <button className="btn btn-outline btn-sm" disabled={!clip} onClick={() => clip && setMany(targets(), clip)}><ClipboardPaste size={14} /> הדבקה{sel.size > 1 ? ` על ${sel.size}` : ''}</button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="btn btn-outline btn-sm" onClick={() => setSel(new Set(items.map((i) => i.id)))}>סימון הכול</button>
              <button className="btn btn-ghost btn-sm" disabled={!sel.size} onClick={() => setSel(new Set())}>ניקוי סימון</button>
              <button className="btn btn-soft btn-sm" disabled={sel.size < 1} onClick={() => setMany([...sel], params)} title="מחילה את ההגדרות של התמונה הנוכחית על כל המסומנות">החלה על המסומנות ({sel.size})</button>
              <button className="btn btn-primary btn-sm mr-auto" disabled={!!busy || !items.length} onClick={exportSel}>
                {cur?.photo ? <Save size={14} /> : <Download size={14} />} {busy ? `מייצאת ${busy.done}/${busy.total}…` : cur?.photo ? `שמירה בלקוחה (${targets().length})` : `הורדה (${targets().length})`}
              </button>
            </div>
            {cur?.photo && !cur.photo.original && (
              <p className="mt-2 text-[11px] text-muted">בלקוחה, העריכה נעשית על הגרסה ששמורה באפליקציה (עד 1600 פיקסלים בצלע הארוכה). לקובץ בגודל מלא להדפסה, טעני את הקבצים המקוריים דרך "תמונות מהמחשב" והורידי אותם.</p>
            )}
          </div>

          {/* פאנל */}
          <div className="card h-fit p-4">
            <div className="mb-3 flex gap-1 rounded-full bg-ink/5 p-1">
              {TABS.map((t) => <button key={t.k} onClick={() => setTab(t.k)} className={`flex-1 rounded-full px-2 py-1.5 text-xs font-medium ${tab === t.k ? 'bg-surface shadow-soft' : 'text-muted'}`}>{t.l}</button>)}
            </div>

            {tab === 'looks' && (
              <div>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <input ref={cubeRef} type="file" multiple accept=".cube" hidden onChange={(e) => { onCube(e.target.files); e.target.value = ''; }} />
                  <button className="btn btn-outline btn-sm" onClick={() => cubeRef.current?.click()}><Upload size={14} /> טעינת הלוקים שלי (CUBE)</button>
                  {params.look && !asset && <Chip tone="warn">הלוק של התמונה הזו לא טעון במחשב הזה</Chip>}
                </div>
                {params.look && asset && (
                  <Slider label="עוצמת הלוק" value={params.lookAmount} min={0} max={100} def={100} onChange={(v) => setParams({ lookAmount: v })} fmt={(v) => `${v}%`} />
                )}
                {bundles.length > 0 && (
                  <div className="mb-4 rounded-xl border border-accent/40 bg-accent/5 p-3">
                    <div className="mb-2 text-xs font-semibold text-ink/80">הסגנון שלי (אוטומטי)</div>
                    {bundles.map((a) => (
                      <div key={a.id} className="mb-3 last:mb-0">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="font-medium" dir="auto">{a.name}</span>
                          <Chip tone="muted">{a.meta!.k > 1 ? `${a.meta!.k} סוגי סצנה` : 'לוק אחד'} · {a.meta!.pairs} זוגות</Chip>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button className="btn btn-primary btn-sm" disabled={!!busy || !items.length} onClick={() => applyStyle(a, targets())}>
                            {sel.size ? `החלה על ${sel.size} המסומנות` : 'החלה על התמונה הזו'}
                          </button>
                          <button className="btn btn-outline btn-sm" disabled={!!busy || items.length < 2} onClick={() => applyStyle(a, items.map((i) => i.id))}>על כל התמונות ({items.length})</button>
                          <button className="btn btn-ghost btn-sm" title="מחיקת הסגנון מהמחשב הזה" onClick={() => { if (confirm(`למחוק את הסגנון "${a.name}" מהמחשב הזה?`)) deleteLook(a.id); }}><Trash2 size={13} /></button>
                        </div>
                        {a.meta!.k > 1 && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                            <span>בחירה ידנית של סוג:</span>
                            {a.meta!.counts.map((c, j) => (
                              <button key={j} onClick={() => setParams({ look: styleLookId(a.id, j), lookAmount: 100 })}
                                className={`rounded-full border px-2 py-0.5 ${params.look === styleLookId(a.id, j) ? 'border-accent bg-accent/10 text-ink' : 'border-line'}`}>סוג {j + 1} ({c})</button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                    <p className="mt-2 text-[11px] text-muted">הסגנון משנה צבע, גוון ובהירות בלבד. אחרי ההחלה אפשר להמשיך לכוון ידנית כל תמונה.</p>
                  </div>
                )}
                <div className="mb-3 grid grid-cols-3 gap-2">
                  <LookThumb small={small} params={defaultParams()} lut={null} label="ללא לוק" active={!params.look && neutral} onClick={() => setParams(defaultParams())} />
                </div>
                {Object.entries(groups).map(([g, list]) => (
                  <div key={g} className="mb-4">
                    <div className="mb-1.5 text-xs font-semibold text-ink/70">{g}</div>
                    <div className="grid grid-cols-3 gap-2">
                      {list.map((a) => (
                        <LookThumb key={a.id} small={small} params={normalizeParams({ look: a.id, lookAmount: 100 })} lut={lutOfAsset(a)} label={a.name.replace(/^\d+\s*/, '')}
                          active={params.look === a.id} onClick={() => setParams({ look: a.id, lookAmount: params.look === a.id ? params.lookAmount : 100 })}
                          onDelete={() => { if (confirm(`למחוק את הלוק "${a.name}" מהמחשב הזה?`)) deleteLook(a.id); }} />
                      ))}
                    </div>
                  </div>
                ))}
                {!groups[MY_LOOKS_GROUP] && (
                  <div className="mb-4 rounded-xl border border-dashed border-line p-3 text-xs text-muted">הלוקים שלך (קבצי CUBE) לא נשמרים באתר. כדי לראות אותם כאן, לחצי על "טעינת הלוקים שלי" ובחרי את הקבצים מהמחשב. הם יישמרו רק בדפדפן הזה.</div>
                )}
                <div className="mb-1.5 text-xs font-semibold text-ink/70">נקודות התחלה</div>
                <div className="grid grid-cols-3 gap-2">
                  {STARTER_LOOKS.map((l) => (
                    <LookThumb key={l.id} small={small} params={normalizeParams(l.params)} lut={null} label={l.name} active={false}
                      onClick={() => setParams(normalizeParams(l.params))} />
                  ))}
                </div>
                {presets.length > 0 && (
                  <div className="mt-4">
                    <div className="mb-1.5 text-xs font-semibold text-ink/70">הפריסטים ששמרתי</div>
                    <div className="grid grid-cols-3 gap-2">
                      {presets.map((pr) => {
                        return (
                          <LookThumb key={pr.id} small={small} params={normalizeParams(pr.params)} lut={resolveLook(lookAssets, pr.params.look)} label={pr.name} active={false}
                            onClick={() => setParams(normalizeParams(pr.params))}
                            onDelete={async () => { if (confirm(`למחוק את הפריסט "${pr.name}"?`)) await setKV('editPresets', presets.filter((x) => x.id !== pr.id)); }} />
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="mt-4 flex gap-2">
                  <input className="input" placeholder="שם לפריסט חדש" value={presetName} onChange={(e) => setPresetName(e.target.value)} />
                  <button className="btn btn-soft btn-sm" disabled={!presetName.trim()} onClick={savePreset}>שמירה</button>
                </div>
              </div>
            )}

            {tab === 'light' && (
              <div>
                <Slider label="חשיפה" value={params.exposure} min={-3} max={3} step={0.05} onChange={(v) => setParams({ exposure: v })} fmt={(v) => v.toFixed(2)} />
                <Slider label="ניגודיות" value={params.contrast} min={-100} max={100} onChange={(v) => setParams({ contrast: v })} />
                <Slider label="היילייטס" value={params.highlights} min={-100} max={100} onChange={(v) => setParams({ highlights: v })} />
                <Slider label="צללים" value={params.shadows} min={-100} max={100} onChange={(v) => setParams({ shadows: v })} />
                <Slider label="לבנים" value={params.whites} min={-100} max={100} onChange={(v) => setParams({ whites: v })} />
                <Slider label="שחורים" value={params.blacks} min={-100} max={100} onChange={(v) => setParams({ blacks: v })} />
                <Slider label="מט (הרמת שחורים)" value={params.fade} min={0} max={100} onChange={(v) => setParams({ fade: v })} />
              </div>
            )}

            {tab === 'color' && (
              <div>
                <Slider label="טמפרטורה (קר ← חם)" value={params.temp} min={-100} max={100} onChange={(v) => setParams({ temp: v })} />
                <Slider label="גוון (ירוק ← ורוד)" value={params.tint} min={-100} max={100} onChange={(v) => setParams({ tint: v })} />
                <Slider label="ויברנס" value={params.vibrance} min={-100} max={100} onChange={(v) => setParams({ vibrance: v })} />
                <Slider label="רוויה" value={params.saturation} min={-100} max={100} onChange={(v) => setParams({ saturation: v })} />
                <div className="mb-2 mt-4 text-xs font-semibold text-ink/70">צבע לפי תחום (HSL)</div>
                <div className="mb-3 flex flex-wrap gap-1">
                  {HSL_BANDS.map((b, i) => (
                    <button key={b} onClick={() => setBand(i)} className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${band === i ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>
                      {b}{(params.hsl.h[i] || params.hsl.s[i] || params.hsl.l[i]) ? ' •' : ''}
                    </button>
                  ))}
                </div>
                <Slider label="גוון" value={params.hsl.h[band]} min={-100} max={100} onChange={(v) => setHsl('h', v)} />
                <Slider label="רוויה" value={params.hsl.s[band]} min={-100} max={100} onChange={(v) => setHsl('s', v)} />
                <Slider label="בהירות" value={params.hsl.l[band]} min={-100} max={100} onChange={(v) => setHsl('l', v)} />
                <div className="mb-2 mt-4 text-xs font-semibold text-ink/70">גוון בצללים ובהיילייטס (Split Toning)</div>
                <Slider label="צללים: גוון" value={params.split.shHue} min={0} max={360} def={30} onChange={(v) => setParams((p) => ({ ...p, split: { ...p.split, shHue: v } }))} fmt={(v) => `${v}°`} />
                <Slider label="צללים: עוצמה" value={params.split.shSat} min={0} max={100} onChange={(v) => setParams((p) => ({ ...p, split: { ...p.split, shSat: v } }))} />
                <Slider label="היילייטס: גוון" value={params.split.hiHue} min={0} max={360} def={45} onChange={(v) => setParams((p) => ({ ...p, split: { ...p.split, hiHue: v } }))} fmt={(v) => `${v}°`} />
                <Slider label="היילייטס: עוצמה" value={params.split.hiSat} min={0} max={100} onChange={(v) => setParams((p) => ({ ...p, split: { ...p.split, hiSat: v } }))} />
                <Slider label="איזון" value={params.split.balance} min={-100} max={100} onChange={(v) => setParams((p) => ({ ...p, split: { ...p.split, balance: v } }))} />
              </div>
            )}

            {tab === 'curve' && <CurveEditor points={params.curve} onChange={(c) => setParams({ curve: c })} />}

            {tab === 'fx' && (
              <div>
                <Slider label="Clarity (ניגודיות מקומית)" value={params.clarity} min={-100} max={100} onChange={(v) => setParams({ clarity: v })} />
                <Slider label="Texture (פרטים עדינים)" value={params.texture} min={-100} max={100} onChange={(v) => setParams({ texture: v })} />
                <Slider label="Dehaze" value={params.dehaze} min={-100} max={100} onChange={(v) => setParams({ dehaze: v })} />
                <Slider label="וינייטה (כהה ← בהיר)" value={params.vignette} min={-100} max={100} onChange={(v) => setParams({ vignette: v })} />
                <Slider label="גרעין" value={params.grain} min={0} max={100} onChange={(v) => setParams({ grain: v })} />
                <p className="mt-2 text-[11px] text-muted">הגרעין והווינייטה נראים טוב יותר בייצוא המלא מאשר בתצוגה המוקטנת.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
