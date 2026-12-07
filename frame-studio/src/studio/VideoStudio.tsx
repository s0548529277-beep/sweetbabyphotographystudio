import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowRight, ImagePlus, Music, Pause, Play, Plus, Trash2, Video, X } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { BUILTIN_FONTS } from '../lib/builtinFonts';
import { DEFAULT_VIDEO_OPTS, VIDEO_FORMATS, VIDEO_QUALITY, buildTimeline, pickRecorderType, renderFrame, renderVideo, type Transition, type VideoOpts } from '../lib/videoMaker';
import { download, thumbUrl, uid, useBlobUrl } from '../lib/images';
import type { Photo } from '../lib/types';
import { Chip, Empty, Progress, useToast } from '../components/ui';
import VideoTemplates from './VideoTemplates';

interface Item { id: string; name: string; photo?: Photo; blob?: Blob }
const LONG = 1600;
const PREVIEW_W = 300;
const NO_PHOTOS: Photo[] = [];

function Thumb({ item, onLeft, onRight, onRemove }: { item: Item; onLeft: () => void; onRight: () => void; onRemove: () => void }) {
  const looseUrl = useBlobUrl(item.photo ? undefined : item.blob);
  const url = item.photo ? thumbUrl(item.photo) : looseUrl;
  return (
    <div className="group relative shrink-0 overflow-hidden rounded-lg border border-line">
      <img src={url} alt={item.name} className="aspect-square w-[84px] object-cover" />
      <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-ink/70 to-transparent px-1 pb-0.5 pt-4 text-white">
        <button onClick={onRight} aria-label="קדימה" className="rounded p-0.5 hover:bg-white/20"><ArrowRight size={13} /></button>
        <button onClick={onLeft} aria-label="אחורה" className="rounded p-0.5 hover:bg-white/20"><ArrowLeft size={13} /></button>
      </div>
      <button onClick={onRemove} aria-label="הסרה מהסרטון" className="absolute left-1 top-1 hidden rounded-full bg-ink/60 p-1 text-white group-hover:block"><X size={11} /></button>
    </div>
  );
}

export default function VideoStudio() {
  const toast = useToast();
  const { brand } = useBrand();
  const [sp, setSp] = useSearchParams();
  const clients = useLiveQuery(() => db.clients.filter((c) => !c.lead).toArray(), []) ?? [];
  const clientId = sp.get('client') ?? '';
  const client = clients.find((c) => c.id === clientId);
  const photos = useLiveQuery(() => (clientId ? db.photos.where('clientId').equals(clientId).sortBy('order') : Promise.resolve(NO_PHOTOS)), [clientId]) ?? NO_PHOTOS;
  const [loose, setLoose] = useState<Item[]>([]);
  const [onlyPicked, setOnlyPicked] = useState(true);
  const picks = useMemo(() => photos.filter((p) => p.heart || (!photos.some((x) => x.heart) && p.inSelection)), [photos]);
  const pool = useMemo<Item[]>(
    () => [...(onlyPicked && picks.length ? picks : photos.filter((p) => p.cull !== 'reject')).map((p) => ({ id: p.id, name: p.name, photo: p })), ...loose],
    [photos, picks, onlyPicked, loose],
  );

  const [order, setOrder] = useState<string[]>([]);
  const dropped = useRef(new Set<string>());
  useEffect(() => {
    setOrder((prev) => {
      const ids = new Set(pool.map((p) => p.id));
      const kept = prev.filter((id) => ids.has(id));
      const next = [...kept, ...pool.map((p) => p.id).filter((id) => !prev.includes(id) && !dropped.current.has(id))];
      return next.length === prev.length && next.every((id, i) => id === prev[i]) ? prev : next;
    });
  }, [pool]);
  const items = order.map((id) => pool.find((p) => p.id === id)).filter(Boolean) as Item[];
  const tray = pool.filter((p) => !order.includes(p.id));

  const [opts, setOpts] = useState<VideoOpts>({ ...DEFAULT_VIDEO_OPTS, textColor: brand.colors.ink, bg: brand.colors.bg });
  const set = (p: Partial<VideoOpts>) => setOpts((o) => ({ ...o, ...p }));
  const [formatId, setFormatId] = useState('story');
  const [qualityId, setQualityId] = useState<'fast' | 'hq'>('fast');
  const format = VIDEO_FORMATS.find((f) => f.id === formatId)!;
  const quality = VIDEO_QUALITY.find((q) => q.id === qualityId)!;
  const [music, setMusic] = useState<File | null>(null);
  const [musicVol, setMusicVol] = useState(0.7);
  const musicRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const touched = useRef({ title: false, endTitle: false });
  const [mode, setMode] = useState<'tpl' | 'free'>('tpl');

  // ברירות מחדל לכותרת ולכרטיס הסיום
  useEffect(() => {
    setOpts((o) => ({
      ...o,
      title: touched.current.title ? o.title : (client?.baby.nameHe || client?.name || ''),
      endTitle: touched.current.endTitle ? o.endTitle : brand.name,
      endSub: o.endSub || [brand.tagline, brand.phone].filter(Boolean).join(' · '),
    }));
  }, [client?.id, brand.name]);
  useEffect(() => { setOpts((o) => ({ ...o, textColor: brand.colors.ink, bg: brand.colors.bg })); }, [brand.colors.ink, brand.colors.bg]);
  useEffect(() => {
    if (!brand.logo) { set({ logo: null }); return; }
    let dead = false;
    fetch(brand.logo).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((b) => { if (!dead) set({ logo: b }); }).catch(() => set({ logo: null }));
    return () => { dead = true; };
  }, [brand.logo]);

  // פענוח התמונות
  const bmps = useRef(new Map<string, ImageBitmap>());
  const [ver, setVer] = useState(0);
  useEffect(() => {
    let dead = false;
    (async () => {
      for (const it of items) {
        if (bmps.current.has(it.id)) continue;
        const blob = it.photo ? (it.photo.editedBlob ?? it.photo.preview) : it.blob!;
        try {
          const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: LONG, resizeQuality: 'high' } as ImageBitmapOptions).catch(() => createImageBitmap(blob));
          if (dead) return;
          bmps.current.set(it.id, bmp);
          setVer((v) => v + 1);
        } catch (e) { console.warn('תמונה לא נטענה', e); }
      }
    })();
    return () => { dead = true; };
  }, [order, pool]);
  useEffect(() => { document.fonts.load(`40px "${opts.font}"`).then(() => setVer((v) => v + 1)).catch(() => undefined); }, [opts.font]);

  const imgs = items.map((i) => bmps.current.get(i.id)).filter(Boolean) as ImageBitmap[];
  const tl = useMemo(() => buildTimeline(imgs.length, opts), [imgs.length, opts.secPerPhoto, opts.transition, opts.transSec, opts.intro, opts.endCard]);

  // תצוגה מקדימה
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const pw = PREVIEW_W, ph = Math.round((PREVIEW_W * format.h) / format.w);
  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    c.width = pw; c.height = ph;
    renderFrame(c.getContext('2d')!, pw, ph, t, tl, imgs, opts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, tl, opts, ver, formatId, imgs.length]);
  useEffect(() => {
    if (!playing) return;
    const t0 = performance.now() - t * 1000;
    let id = 0;
    const tick = () => {
      const now = (performance.now() - t0) / 1000;
      if (now >= tl.total) { setT(0); setPlaying(false); return; }
      setT(now);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, tl.total]);

  async function onLoose(files: FileList | null) {
    if (!files?.length) return;
    const add: Item[] = [...files].filter((f) => f.type.startsWith('image/')).map((f) => ({ id: uid('lo'), name: f.name, blob: f }));
    setLoose((l) => [...l, ...add]);
  }
  const move = (i: number, d: number) => setOrder((o) => { const n = [...o], j = i + d; if (j < 0 || j >= n.length) return o; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const remove = (id: string) => { dropped.current.add(id); setOrder((o) => o.filter((x) => x !== id)); };
  const add = (id: string) => { dropped.current.delete(id); setOrder((o) => [...o, id]); };

  const [busy, setBusy] = useState<{ p: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const recorder = useMemo(() => pickRecorderType(), []);

  async function make() {
    if (!imgs.length || imgs.length < items.length) { toast('התמונות עדיין נטענות, נסי שוב בעוד רגע', 'bad'); return; }
    setPlaying(false);
    abort.current = new AbortController();
    setBusy({ p: 0 });
    try {
      const { blob, ext } = await renderVideo({
        imgs, opts, format, scale: quality.scale, bps: quality.bps, music, musicVol,
        onProgress: (p) => setBusy({ p }), signal: abort.current.signal,
      });
      download(blob, `${(client?.name ?? 'סרטון').replace(/[\\/:*?"<>|]/g, '')}.${ext}`);
      toast(`הסרטון מוכן והורד (${(blob.size / 1048576).toFixed(1)} מ״ב, ${ext.toUpperCase()})`);
    } catch (e) {
      if (!abort.current?.signal.aborted) toast((e as Error).message || 'יצירת הסרטון נכשלה', 'bad');
    }
    setBusy(null);
  }

  const secs = Math.round(tl.total);
  const fonts = BUILTIN_FONTS;
  const orderCard = (
            <div className="card p-3">
              <div className="mb-2 flex items-center gap-2 text-xs text-muted">סדר התמונות <Chip tone="muted">{items.length} בסרטון</Chip></div>
              <div className="scroll-thin flex gap-2 overflow-x-auto pb-2">
                {items.map((it, i) => <Thumb key={it.id} item={it} onLeft={() => move(i, 1)} onRight={() => move(i, -1)} onRemove={() => remove(it.id)} />)}
              </div>
              {tray.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                  <span>לא בסרטון:</span>
                  {tray.slice(0, 12).map((p) => <button key={p.id} onClick={() => add(p.id)} className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 hover:bg-ink/5"><Plus size={10} />{p.name.slice(0, 14)}</button>)}
                  {tray.length > 12 && <span>ועוד {tray.length - 12}</span>}
                </div>
              )}
            </div>
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="h-display text-xl font-semibold">סטודיו וידאו</h2>
          <p className="mt-0.5 text-sm text-muted">סרטון קצר מהתמונות של הלקוחה, עם כותרת, מעברים, מוזיקה ושם הסטודיו בסוף. הכול נוצר בדפדפן.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input !w-auto min-w-[160px]" value={clientId} onChange={(e) => { const v = e.target.value; if (v) sp.set('client', v); else sp.delete('client'); setSp(sp, { replace: true }); dropped.current.clear(); touched.current = { title: false, endTitle: false }; }}>
            <option value="">בחרי לקוחה…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {clientId && picks.length > 0 && <button className="btn btn-outline btn-sm" onClick={() => setOnlyPicked((v) => !v)}>{onlyPicked ? `רק הנבחרות (${picks.length})` : 'כל התמונות'}</button>}
          <input ref={fileRef} type="file" multiple accept="image/*" hidden onChange={(e) => { onLoose(e.target.files); e.target.value = ''; }} />
          <button className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()}><ImagePlus size={14} /> תמונות מהמחשב</button>
        </div>
      </div>

      {!recorder && <div className="mb-4 rounded-xl bg-warn/10 p-3 text-sm text-warn">הדפדפן הזה לא יודע להקליט וידאו. כדי ליצור סרטון, פתחי את פריים ב-Chrome או ב-Edge.</div>}

      <div className="mb-4 flex gap-1.5 rounded-full bg-ink/5 p-1 sm:w-fit">
        {([['tpl', 'תבניות מוכנות (30 שניות)'], ['free', 'חופשי']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setMode(k)} className={`flex-1 rounded-full px-4 py-1.5 text-sm font-medium sm:flex-none ${mode === k ? 'bg-surface text-brand shadow-soft' : 'text-muted'}`}>{l}</button>
        ))}
      </div>

      {mode === 'tpl' && (
        <div className="space-y-4">
          {pool.length > 0 && orderCard}
          <VideoTemplates client={client} brand={brand} imgs={imgs} logo={opts.logo ?? null} photoCount={items.length} />
        </div>
      )}

      {mode === 'free' && (!pool.length ? (
        <Empty icon="🎬" title="בחרי לקוחה או העלי תמונות" sub="הסרטון נבנה מהתמונות הנבחרות של לקוחה, או מתמונות שתעלי מהמחשב." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0 space-y-4">
            {orderCard}

            <div className="card flex flex-col items-center gap-3 bg-ink/5 p-4 sm:flex-row sm:items-start sm:justify-center">
              <canvas ref={canvasRef} className="rounded-md shadow-soft" style={{ width: pw, height: ph }} />
              <div className="flex w-full max-w-[260px] flex-col gap-2 self-center">
                <button className="btn btn-outline btn-sm" disabled={!imgs.length} onClick={() => setPlaying((p) => !p)}>{playing ? <><Pause size={14} /> עצירה</> : <><Play size={14} /> תצוגה מקדימה</>}</button>
                <input type="range" dir="ltr" min={0} max={Math.max(0.01, tl.total)} step={0.05} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} className="w-full accent-[rgb(var(--brand))]" aria-label="מיקום בסרטון" />
                <div className="text-center text-xs text-muted">אורך הסרטון: כ-{secs} שניות</div>
              </div>
            </div>

            <div className="card p-4">
              {busy ? (
                <div className="space-y-2">
                  <div className="text-sm font-medium">מקליטה את הסרטון… {Math.round(busy.p * 100)}%</div>
                  <Progress value={Math.round(busy.p * 100)} max={100} />
                  <p className="text-xs text-muted">ההקלטה רצה בזמן אמת, כמו אורך הסרטון. חשוב להשאיר את הלשונית הזו פתוחה ולא לעבור ללשונית אחרת עד הסיום.</p>
                  <button className="btn btn-outline btn-sm" onClick={() => abort.current?.abort()}>ביטול</button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <button className="btn btn-primary" disabled={!imgs.length || !recorder || imgs.length < items.length} onClick={make}><Video size={16} /> יצירת הסרטון והורדה</button>
                  <span className="text-xs text-muted">{recorder ? `ייצא כ-${recorder.ext.toUpperCase()}. יצירה = כ-${secs} שניות המתנה.` : ''}</span>
                </div>
              )}
            </div>
          </div>

          <div className="card h-fit space-y-4 p-4">
            <div>
              <div className="label">פורמט</div>
              <div className="flex flex-wrap gap-1.5">
                {VIDEO_FORMATS.map((f) => <button key={f.id} onClick={() => setFormatId(f.id)} className={`rounded-full px-3 py-1 text-xs font-medium ${formatId === f.id ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{f.label}</button>)}
              </div>
            </div>
            <div>
              <div className="label">איכות</div>
              <div className="flex gap-1.5">
                {VIDEO_QUALITY.map((q) => <button key={q.id} onClick={() => setQualityId(q.id)} className={`rounded-full px-3 py-1 text-xs font-medium ${qualityId === q.id ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{q.label}</button>)}
              </div>
            </div>
            <div>
              <div className="label">שניות לכל תמונה: {opts.secPerPhoto.toFixed(1)}</div>
              <input type="range" dir="ltr" min={1.5} max={8} step={0.1} value={opts.secPerPhoto} onChange={(e) => set({ secPerPhoto: Number(e.target.value) })} className="w-full accent-[rgb(var(--brand))]" />
            </div>
            <div>
              <div className="label">מעבר בין תמונות</div>
              <div className="flex gap-1.5">
                {([['fade', 'הצלבה'], ['slide', 'החלקה'], ['none', 'חיתוך']] as [Transition, string][]).map(([k, l]) => (
                  <button key={k} onClick={() => set({ transition: k })} className={`rounded-full px-3 py-1 text-xs font-medium ${opts.transition === k ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{l}</button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={opts.kenBurns} onChange={(e) => set({ kenBurns: e.target.checked })} /> תנועה עדינה בתמונות (זום וסחיפה)</label>

            <div className="space-y-2 border-t border-line pt-3">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={opts.intro} onChange={(e) => set({ intro: e.target.checked })} /> כרטיס פתיחה</label>
              {opts.intro && (
                <>
                  <input className="input" value={opts.title} onChange={(e) => { touched.current.title = true; set({ title: e.target.value }); }} placeholder="כותרת (למשל שם התינוק)" aria-label="כותרת" />
                  <input className="input" value={opts.subtitle} onChange={(e) => set({ subtitle: e.target.value })} placeholder="שורה מתחת (למשל תאריך)" aria-label="שורה מתחת לכותרת" />
                </>
              )}
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={opts.endCard} onChange={(e) => set({ endCard: e.target.checked })} /> כרטיס סיום</label>
              {opts.endCard && (
                <>
                  <input className="input" value={opts.endTitle} onChange={(e) => { touched.current.endTitle = true; set({ endTitle: e.target.value }); }} placeholder="שם הסטודיו" aria-label="כותרת הסיום" />
                  <input className="input" value={opts.endSub} onChange={(e) => set({ endSub: e.target.value })} placeholder="טלפון או כתובת" aria-label="שורה בסיום" />
                </>
              )}
              <div className="flex items-center gap-2">
                <select className="input" value={opts.font} onChange={(e) => set({ font: e.target.value })} aria-label="גופן הכרטיסים">{fonts.map((f) => <option key={f.family} value={f.family}>{f.label}</option>)}</select>
                <input type="color" value={opts.textColor} onChange={(e) => set({ textColor: e.target.value })} className="h-9 w-10 cursor-pointer rounded border border-line" aria-label="צבע כיתוב" />
                <input type="color" value={opts.bg} onChange={(e) => set({ bg: e.target.value })} className="h-9 w-10 cursor-pointer rounded border border-line" aria-label="צבע רקע" />
              </div>
            </div>

            <div className="space-y-2 border-t border-line pt-3">
              <div className="label">מוזיקה</div>
              <input ref={musicRef} type="file" accept="audio/*" hidden onChange={(e) => { setMusic(e.target.files?.[0] ?? null); e.target.value = ''; }} />
              {music ? (
                <div className="flex items-center gap-2 text-sm"><Music size={14} /><span className="truncate" dir="auto">{music.name}</span><button className="btn btn-ghost btn-sm mr-auto" onClick={() => setMusic(null)} aria-label="הסרת המוזיקה"><Trash2 size={13} /></button></div>
              ) : (
                <button className="btn btn-outline btn-sm" onClick={() => musicRef.current?.click()}><Music size={14} /> בחירת קובץ שמע</button>
              )}
              {music && (
                <div>
                  <div className="label">עוצמה: {Math.round(musicVol * 100)}%</div>
                  <input type="range" dir="ltr" min={0.1} max={1} step={0.05} value={musicVol} onChange={(e) => setMusicVol(Number(e.target.value))} className="w-full accent-[rgb(var(--brand))]" />
                </div>
              )}
              <p className="text-[11px] text-muted">אפשר להשתמש רק במוזיקה שיש לך זכות להשתמש בה (שירים מוגנים בזכויות יוצרים עלולים להיחסם ברשתות). המוזיקה נחתכת לאורך הסרטון ודועכת בסוף.</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
