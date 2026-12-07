import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, ImagePlus, Shuffle, Trash2, Wand2 } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { BUILTIN_FONTS } from '../lib/builtinFonts';
import { BG_SWATCHES, FORMATS, TEMPLATES, computeLayout, countPhotoSlots, drawCollage, formatSize, type DrawOpts, type Geometry, type Rect, type SlotView, type Template } from '../lib/collage';
import { canvasToBlob, download, thumbUrl, uid, useBlobUrl } from '../lib/images';
import type { Photo } from '../lib/types';
import { Chip, Empty, useToast } from '../components/ui';

interface Item { id: string; name: string; photo?: Photo; blob?: Blob }
type Bmp = ImageBitmap;
const PREVIEW_LONG = 900;
const FONT_CHOICES = BUILTIN_FONTS.filter((f) => ['Playpen Sans Hebrew', 'Gveret Levin', 'Amatic SC', 'Suez One', 'Frank Ruhl Libre', 'Heebo'].includes(f.family));

function TemplateThumb({ t, active, onClick, ratio }: { t: Template; active: boolean; onClick: () => void; ratio: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const W = 80, H = Math.round(80 / ratio);
    c.width = W; c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#D9C6AE'; ctx.fillRect(0, 0, W, H);
    const lay = computeLayout(t.tree, { W, H, margin: 4, gap: 2, sigH: 0 });
    ctx.fillStyle = '#8A6D55';
    lay.photos.forEach((r) => ctx.fillRect(r.x, r.y, r.w, r.h));
    ctx.fillStyle = '#F7F3EE';
    lay.texts.forEach((r) => ctx.fillRect(r.x, r.y, r.w, r.h));
  }, [t, ratio]);
  return (
    <button onClick={onClick} className={`rounded-lg border-2 p-1 text-center ${active ? 'border-accent bg-accent/10' : 'border-transparent hover:border-line'}`}>
      <canvas ref={ref} className="mx-auto block w-full rounded" />
      <span className="mt-1 block text-[10px]">{t.name}</span>
    </button>
  );
}

function PoolThumb({ item, used, onClick }: { item: Item; used: boolean; onClick: () => void }) {
  const lu = useBlobUrl(item.photo ? undefined : item.blob);
  const url = item.photo ? thumbUrl(item.photo) : lu;
  return (
    <button onClick={onClick} className="relative shrink-0 overflow-hidden rounded-lg" title={item.name}>
      <img src={url} alt={item.name} className="aspect-square w-20 object-cover" />
      {used && <span className="absolute bottom-1 left-1 rounded bg-good px-1 text-[9px] text-white">בשימוש</span>}
    </button>
  );
}

export default function CollageStudio() {
  const toast = useToast();
  const { brand } = useBrand();
  const [sp, setSp] = useSearchParams();
  const clients = useLiveQuery(() => db.clients.filter((c) => !c.lead).toArray(), []) ?? [];
  const clientId = sp.get('client') ?? '';
  const photos = useLiveQuery(() => (clientId ? db.photos.where('clientId').equals(clientId).sortBy('order') : Promise.resolve([] as Photo[])), [clientId]) ?? [];
  const [loose, setLoose] = useState<Item[]>([]);
  const [onlyPicked, setOnlyPicked] = useState(true);
  const picks = photos.filter((p) => p.heart || (!photos.some((x) => x.heart) && p.inSelection));
  const pool = useMemo<Item[]>(() => [...(onlyPicked && picks.length ? picks : photos.filter((p) => p.cull !== 'reject')).map((p) => ({ id: p.id, name: p.name, photo: p })), ...loose], [photos, picks, onlyPicked, loose]);

  const [formatId, setFormatId] = useState('a4p');
  const format = FORMATS.find((f) => f.id === formatId)!;
  const [tplId, setTplId] = useState('mosaic6');
  const tpl = TEMPLATES.find((t) => t.id === tplId) ?? TEMPLATES[0];
  const nSlots = countPhotoSlots(tpl.tree);
  const [assign, setAssign] = useState<(string | null)[]>([]);
  const [views, setViews] = useState<SlotView[]>([]);
  const [selSlot, setSelSlot] = useState(0);
  const [gap, setGap] = useState(1.4);
  const [margin, setMargin] = useState(4.5);
  const [radius, setRadius] = useState(0);
  const [bg, setBg] = useState(BG_SWATCHES[0]);
  const [tileBg, setTileBg] = useState('#E4E4E0');
  const [text, setText] = useState('יום הולדת 1');
  const [textColor, setTextColor] = useState('#E58BB0');
  const [textFont, setTextFont] = useState('Playpen Sans Hebrew');
  const [sig, setSig] = useState<'none' | 'logo' | 'name'>('name');
  const [sigText, setSigText] = useState('');
  const [sigFont, setSigFont] = useState('Playpen Sans Hebrew');
  const [sigColor, setSigColor] = useState('#8A5A2B');
  const [exportKind, setExportKind] = useState<'screen' | 'print'>('print');
  const [busy, setBusy] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bmps = useRef(new Map<string, Bmp>());
  const [ver, setVer] = useState(0);
  const [logoBmp, setLogoBmp] = useState<ImageBitmap | null>(null);
  const layoutRef = useRef<{ rects: Rect[]; scale: number } | null>(null);

  useEffect(() => { setSigText((t) => t || brand.name); }, [brand.name]);
  useEffect(() => {
    if (!brand.logo) { setLogoBmp(null); return; }
    fetch(brand.logo).then((r) => r.blob()).then((b) => createImageBitmap(b)).then(setLogoBmp).catch(() => setLogoBmp(null));
  }, [brand.logo]);
  useEffect(() => { for (const f of [textFont, sigFont]) document.fonts.load(`40px "${f}"`).then(() => setVer((v) => v + 1)).catch(() => undefined); }, [textFont, sigFont]);

  // התאמת תבנית לפורמט
  useEffect(() => { if (!tpl.orient.includes(format.orient)) { const t = TEMPLATES.find((x) => x.orient.includes(format.orient)); if (t) setTplId(t.id); } }, [format, tpl]);
  useEffect(() => {
    setAssign((a) => Array.from({ length: nSlots }, (_, i) => a[i] ?? null));
    setViews((v) => Array.from({ length: nSlots }, (_, i) => v[i] ?? { zoom: 1, dx: 0, dy: 0 }));
    setSelSlot((s) => Math.min(s, Math.max(0, nSlots - 1)));
  }, [nSlots]);

  // פענוח תמונות לתצוגה
  useEffect(() => {
    let dead = false;
    (async () => {
      for (const id of assign) {
        if (!id || bmps.current.has(id)) continue;
        const it = pool.find((p) => p.id === id);
        if (!it) continue;
        const blob = it.photo ? (it.photo.editedBlob ?? it.photo.preview) : it.blob!;
        try {
          const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: PREVIEW_LONG, resizeQuality: 'high' } as ImageBitmapOptions);
          if (dead) return;
          bmps.current.set(id, bmp);
          setVer((v) => v + 1);
        } catch (e) { console.warn('תמונה לא נטענה', e); }
      }
    })();
    return () => { dead = true; };
  }, [assign, pool]);

  const opts = (): DrawOpts => ({ bg, tileBg, radius: 0, text, textColor, textFont, sig, sigText, sigColor, sigFont, logo: logoBmp ?? undefined });
  const geometry = (long: number): Geometry => {
    const { W, H } = formatSize(format, long);
    const m = Math.min(W, H);
    return { W, H, margin: (margin / 100) * m, gap: (gap / 100) * m, sigH: sig === 'none' ? 0 : H * 0.09 };
  };

  // ציור התצוגה
  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const g = geometry(PREVIEW_LONG);
    c.width = g.W; c.height = g.H;
    const lay = computeLayout(tpl.tree, g);
    layoutRef.current = { rects: lay.photos, scale: 1 };
    const ctx = c.getContext('2d')!;
    const o = { ...opts(), radius: (radius / 100) * Math.min(g.W, g.H) };
    const imgs = assign.map((id) => (id ? bmps.current.get(id) ?? null : null));
    drawCollage(ctx, g, lay, o, imgs, views);
    const r = lay.photos[selSlot];
    if (r) { ctx.save(); ctx.strokeStyle = '#E4572E'; ctx.lineWidth = 3; ctx.setLineDash([8, 5]); ctx.strokeRect(r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3); ctx.restore(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tplId, formatId, assign, views, selSlot, gap, margin, radius, bg, tileBg, text, textColor, textFont, sig, sigText, sigFont, sigColor, logoBmp, ver]);

  // גרירה בתוך אריח
  const drag = useRef<{ slot: number; x: number; y: number; v: SlotView } | null>(null);
  function canvasPoint(e: React.PointerEvent) {
    const c = canvasRef.current!, r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  }
  function down(e: React.PointerEvent) {
    const p = canvasPoint(e);
    const rects = layoutRef.current?.rects ?? [];
    const i = rects.findIndex((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
    if (i < 0) return;
    setSelSlot(i);
    drag.current = { slot: i, x: p.x, y: p.y, v: views[i] ?? { zoom: 1, dx: 0, dy: 0 } };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const d = drag.current; if (!d) return;
    const id = assign[d.slot]; const bmp = id ? bmps.current.get(id) : null;
    const r = layoutRef.current?.rects[d.slot]; if (!bmp || !r) return;
    const p = canvasPoint(e);
    const s = Math.max(r.w / bmp.width, r.h / bmp.height) * Math.max(1, d.v.zoom);
    const spareX = Math.max(0, bmp.width * s - r.w), spareY = Math.max(0, bmp.height * s - r.h);
    const dx = spareX ? Math.max(-1, Math.min(1, d.v.dx - (2 * (p.x - d.x)) / spareX)) : 0;
    const dy = spareY ? Math.max(-1, Math.min(1, d.v.dy - (2 * (p.y - d.y)) / spareY)) : 0;
    setViews((vs) => vs.map((v, i) => (i === d.slot ? { ...v, dx, dy } : v)));
  }

  function putPhoto(id: string) {
    setAssign((a) => {
      const next = [...a];
      let slot = selSlot;
      if (next[slot] && next.includes(null)) slot = next.indexOf(null);
      next[slot] = id;
      const nextEmpty = next.indexOf(null);
      setSelSlot(nextEmpty >= 0 ? nextEmpty : slot);
      return next;
    });
    setViews((vs) => vs.map((v, i) => (i === selSlot ? { zoom: 1, dx: 0, dy: 0 } : v)));
  }
  const autoFill = (shuffle: boolean) => {
    const ids = pool.map((p) => p.id);
    if (shuffle) ids.sort(() => Math.random() - 0.5);
    setAssign(Array.from({ length: nSlots }, (_, i) => ids[i % Math.max(1, ids.length)] ?? null));
    setViews(Array.from({ length: nSlots }, () => ({ zoom: 1, dx: 0, dy: 0 })));
  };
  useEffect(() => { if (pool.length && assign.length && assign.every((a) => !a)) autoFill(false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pool.length, nSlots]);

  async function onLoose(files: FileList | null) {
    if (!files?.length) return;
    const add: Item[] = [...files].filter((f) => f.type.startsWith('image/')).map((f) => ({ id: uid('lo'), name: f.name, blob: f }));
    setLoose((l) => [...l, ...add]);
  }

  async function exportIt(kind: 'png' | 'jpg') {
    setBusy(true);
    try {
      const long = exportKind === 'print' ? (format.id.startsWith('a4') ? 3508 : 3600) : 2000;
      const g = geometry(long);
      const lay = computeLayout(tpl.tree, g);
      const imgs: (ImageBitmap | null)[] = [];
      for (const id of assign) {
        const it = id ? pool.find((p) => p.id === id) : undefined;
        if (!it) { imgs.push(null); continue; }
        const blob = it.photo ? (it.photo.editedBlob ?? it.photo.original ?? it.photo.preview) : it.blob!;
        imgs.push(await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: 2600, resizeQuality: 'high' } as ImageBitmapOptions).catch(() => createImageBitmap(blob)));
      }
      const c = document.createElement('canvas');
      c.width = g.W; c.height = g.H;
      drawCollage(c.getContext('2d')!, g, lay, { ...opts(), radius: (radius / 100) * Math.min(g.W, g.H) }, imgs, views);
      imgs.forEach((b) => b?.close());
      const blob = await canvasToBlob(c, kind === 'png' ? 'image/png' : 'image/jpeg', 0.93);
      download(blob, `collage-${Date.now().toString(36)}.${kind === 'png' ? 'png' : 'jpg'}`);
      toast(`הקולאז' ירד (${g.W}×${g.H})`);
    } catch (e) { console.warn(e); toast('הייצוא נכשל', 'bad'); }
    setBusy(false);
  }

  const used = new Set(assign.filter(Boolean) as string[]);
  const compat = TEMPLATES.filter((t) => t.orient.includes(format.orient));
  const ratio = format.w / format.h;
  const sv = views[selSlot] ?? { zoom: 1, dx: 0, dy: 0 };
  const setSv = (p: Partial<SlotView>) => setViews((vs) => vs.map((v, i) => (i === selSlot ? { ...v, ...p } : v)));
  const hasText = !!tpl.tree && JSON.stringify(tpl.tree).includes('"T"');

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="h-display text-xl font-semibold">סטודיו קולאז'ים</h2>
          <p className="mt-0.5 text-sm text-muted">קולאז' ממוסגר מהתמונות של הלקוחה, עם החתימה שלך. גוררים בתוך אריח כדי להזיז את התמונה.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input !w-auto min-w-[160px]" value={clientId} onChange={(e) => { const v = e.target.value; if (v) sp.set('client', v); else sp.delete('client'); setSp(sp, { replace: true }); setAssign([]); bmps.current.clear(); }}>
            <option value="">בחרי לקוחה…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {clientId && picks.length > 0 && <button className="btn btn-outline btn-sm" onClick={() => setOnlyPicked((v) => !v)}>{onlyPicked ? `רק הנבחרות (${picks.length})` : 'כל התמונות'}</button>}
          <input ref={fileRef} type="file" multiple accept="image/*" hidden onChange={(e) => { onLoose(e.target.files); e.target.value = ''; }} />
          <button className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()}><ImagePlus size={14} /> תמונות מהמחשב</button>
        </div>
      </div>

      {!pool.length ? (
        <Empty icon="🧩" title="בחרי לקוחה או העלי תמונות" sub="הקולאז' נבנה מהתמונות הנבחרות של לקוחה, או מתמונות שתעלי מהמחשב." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0">
            <div className="card flex items-center justify-center bg-ink/5 p-3">
              <canvas ref={canvasRef} className="max-h-[70vh] w-auto max-w-full touch-none rounded-md shadow-soft" onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button className="btn btn-outline btn-sm" onClick={() => autoFill(false)}><Wand2 size={14} /> מילוי אוטומטי</button>
              <button className="btn btn-outline btn-sm" onClick={() => autoFill(true)}><Shuffle size={14} /> ערבוב</button>
              <button className="btn btn-ghost btn-sm" disabled={!assign[selSlot]} onClick={() => setAssign((a) => a.map((x, i) => (i === selSlot ? null : x)))}><Trash2 size={14} /> הסרה מהאריח</button>
              <div className="mr-auto flex items-center gap-2">
                <select className="input !w-auto" value={exportKind} onChange={(e) => setExportKind(e.target.value as 'screen' | 'print')} aria-label="איכות">
                  <option value="print">הדפסה (איכות גבוהה)</option>
                  <option value="screen">מסך (קל)</option>
                </select>
                <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => exportIt('jpg')}><Download size={14} /> JPG</button>
                <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => exportIt('png')}><Download size={14} /> {busy ? 'מייצרת…' : 'PNG'}</button>
              </div>
            </div>
            <div className="mt-3">
              <div className="mb-1 flex items-center gap-2 text-xs text-muted">התמונות <Chip tone="muted">לחיצה על תמונה מציבה אותה באריח המסומן</Chip></div>
              <div className="scroll-thin flex gap-2 overflow-x-auto pb-2">
                {pool.map((it) => <PoolThumb key={it.id} item={it} used={used.has(it.id)} onClick={() => putPhoto(it.id)} />)}
              </div>
            </div>
          </div>

          <div className="card h-fit space-y-4 p-4">
            <div>
              <div className="label">פורמט</div>
              <div className="flex flex-wrap gap-1.5">
                {FORMATS.map((f) => <button key={f.id} onClick={() => setFormatId(f.id)} className={`rounded-full px-3 py-1 text-xs font-medium ${formatId === f.id ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{f.label}</button>)}
              </div>
            </div>
            <div>
              <div className="label">תבנית</div>
              <div className="grid grid-cols-3 gap-1.5">
                {compat.map((t) => <TemplateThumb key={t.id} t={t} ratio={ratio} active={t.id === tplId} onClick={() => setTplId(t.id)} />)}
              </div>
            </div>
            {assign[selSlot] && (
              <div className="rounded-xl bg-bg p-3">
                <div className="mb-1 text-xs font-semibold">האריח המסומן (מס' {selSlot + 1})</div>
                <label className="label">זום</label>
                <input type="range" dir="ltr" min={1} max={3} step={0.05} value={sv.zoom} onChange={(e) => setSv({ zoom: Number(e.target.value) })} className="w-full accent-[rgb(var(--brand))]" />
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {([['רווח', gap, setGap, 0, 5, 0.1], ['שוליים', margin, setMargin, 0, 12, 0.1], ['פינות', radius, setRadius, 0, 6, 0.1]] as const).map(([l, val, set, mn, mx, st]) => (
                <div key={l}><div className="label">{l}</div><input type="range" dir="ltr" min={mn} max={mx} step={st} value={val} onChange={(e) => set(Number(e.target.value))} className="w-full accent-[rgb(var(--brand))]" /></div>
              ))}
            </div>
            <div>
              <div className="label">צבע רקע</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {BG_SWATCHES.map((c) => <button key={c} onClick={() => setBg(c)} aria-label={c} className={`h-7 w-7 rounded-full border-2 ${bg === c ? 'border-accent' : 'border-line'}`} style={{ background: c }} />)}
                <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-7 w-9 cursor-pointer rounded border border-line" aria-label="צבע מותאם" />
              </div>
            </div>
            {hasText && (
              <div className="space-y-2">
                <div className="label">כיתוב באריח הטקסט</div>
                <textarea className="input" rows={2} value={text} onChange={(e) => setText(e.target.value)} />
                <div className="flex items-center gap-2">
                  <select className="input" value={textFont} onChange={(e) => setTextFont(e.target.value)}>{FONT_CHOICES.map((f) => <option key={f.family} value={f.family}>{f.label}</option>)}</select>
                  <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} className="h-9 w-10 cursor-pointer rounded border border-line" aria-label="צבע כיתוב" />
                  <input type="color" value={tileBg} onChange={(e) => setTileBg(e.target.value)} className="h-9 w-10 cursor-pointer rounded border border-line" aria-label="צבע האריח" title="צבע האריח" />
                </div>
              </div>
            )}
            <div className="space-y-2">
              <div className="label">חתימה למטה</div>
              <div className="flex gap-1.5">
                {([['none', 'בלי'], ['name', 'שם בכתב'], ['logo', 'לוגו']] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setSig(k)} disabled={k === 'logo' && !logoBmp} className={`rounded-full px-3 py-1 text-xs font-medium disabled:opacity-40 ${sig === k ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{l}</button>
                ))}
              </div>
              {sig === 'name' && (
                <div className="flex items-center gap-2">
                  <input className="input" value={sigText} onChange={(e) => setSigText(e.target.value)} aria-label="טקסט החתימה" />
                  <select className="input !w-auto" value={sigFont} onChange={(e) => setSigFont(e.target.value)}>{FONT_CHOICES.map((f) => <option key={f.family} value={f.family}>{f.label}</option>)}</select>
                  <input type="color" value={sigColor} onChange={(e) => setSigColor(e.target.value)} className="h-9 w-10 cursor-pointer rounded border border-line" aria-label="צבע החתימה" />
                </div>
              )}
              {!logoBmp && <p className="text-[11px] text-muted">כדי להשתמש בלוגו, מעלים אותו בהגדרות.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
