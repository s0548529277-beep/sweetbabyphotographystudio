import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, BookOpen, ChevronDown, ChevronUp, Copy, FileDown, Plus, Send, Sparkles, Trash2, Undo2 } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { ALBUM_SIZES, type Album, type AlbumSizeKey, type AlbumVersion, type Photo, type Spread } from '../lib/types';
import { LAYOUTS, autoLayout, changeLayout, emptySpread, layoutOf } from '../lib/albumLayout';
import { ensureAlbum, log, patchClient } from '../lib/ops';
import { download, thumbUrl, uid } from '../lib/images';
import { BUILTIN_FONTS } from '../lib/builtinFonts';
import { Chip, Empty, Modal, useConfirm, useToast } from '../components/ui';
import SpreadView, { CoverView } from '../components/SpreadView';
import Composer from '../components/Composer';

const BGS = ['#FBF9F6', '#F4EEE6', '#EDE3D6', '#E4D3C0', '#DDE3D6', '#E9DCD8', '#2B1F17'];

export default function AlbumStudio() {
  const { clientId } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { ask: confirm, node: confirmNode } = useConfirm();
  const { brand } = useBrand();
  const client = useLiveQuery(async () => (await db.clients.get(clientId!)) ?? null, [clientId]);
  const album = useLiveQuery(async () => (await db.albums.where('clientId').equals(clientId!).first()) ?? null, [clientId]);
  const photoList = useLiveQuery(() => db.photos.where('clientId').equals(clientId!).sortBy('order'), [clientId]);
  const designs = useLiveQuery(() => db.designs.toArray(), []) ?? [];
  const captions = useLiveQuery(() => db.captions.toArray(), []) ?? [];
  const uploaded = useLiveQuery(() => db.fonts.toArray(), []) ?? [];

  const [idx, setIdx] = useState<number | 'cover'>(0);
  const [slot, setSlot] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState('');
  const [compose, setCompose] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const photos = useMemo(() => new Map<string, Photo>((photoList ?? []).map((p) => [p.id, p])), [photoList]);
  const v = album?.versions[album.versions.length - 1];
  const locked = !!v && (v.status === 'sent' || v.status === 'approved');

  const pool = useMemo(() => {
    const all = photoList ?? [];
    if (showAll) return all.filter((p) => p.cull !== 'reject');
    const hearts = all.filter((p) => p.heart);
    return hearts.length ? hearts : all.filter((p) => p.inSelection);
  }, [photoList, showAll]);

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    v?.spreads.forEach((s) => s.slots.forEach((p) => p.photoId && m.set(p.photoId, (m.get(p.photoId) ?? 0) + 1)));
    return m;
  }, [v]);

  if (client === undefined || album === undefined || photoList === undefined) return <div className="p-10 text-center text-muted">טוענת…</div>;
  if (!client) return <Empty title="הלקוחה לא נמצאה" action={<Link to="/albums" className="btn btn-outline">לרשימת האלבומים</Link>} />;
  if (!album || !v) {
    return (
      <div className="mx-auto max-w-xl">
        <Empty icon={<BookOpen />} title={`עוד אין אלבום ל${client.name}`} sub="הפריסה האוטומטית תניח את התמונות שנבחרו לפי היחס והמספר בחבילה, ואז אפשר לשנות הכול."
          action={<button className="btn btn-primary btn-lg" onClick={async () => { await ensureAlbum(client); }}><Sparkles size={18} /> בניית אלבום אוטומטית</button>} />
      </div>
    );
  }

  const sp: Spread | undefined = idx === 'cover' ? undefined : v.spreads[idx];
  const unused = pool.filter((p) => !usage.has(p.id)).length;
  const pagesNow = v.spreads.length * 2;
  const extraPages = Math.max(0, pagesNow - client.pkg.albumPages);

  async function mutate(fn: (x: AlbumVersion) => AlbumVersion) {
    if (!album || !v || locked) return;
    await db.albums.put({ ...album, updatedAt: Date.now(), versions: album.versions.map((x) => (x.n === v.n ? fn(x) : x)) });
  }
  const setSpread = (i: number, fn: (s: Spread) => Spread) => mutate((x) => ({ ...x, spreads: x.spreads.map((s, k) => (k === i ? fn(s) : s)) }));
  const patchAlbum = (p: Partial<Album>) => db.albums.put({ ...album!, ...p, updatedAt: Date.now() });

  function place(photoId: string) {
    if (locked) return;
    if (idx === 'cover') { patchAlbum({ coverPhotoId: photoId }); return; }
    const s = v!.spreads[idx];
    let k = slot ?? s.slots.findIndex((x) => !x.photoId);
    if (k < 0) k = 0;
    setSpread(idx, (x) => ({ ...x, slots: x.slots.map((p, j) => (j === k ? { photoId } : p)) }));
    const next = s.slots.findIndex((x, j) => j !== k && !x.photoId);
    setSlot(next >= 0 ? next : null);
  }

  async function rebuild() {
    if (!(await confirm('לבנות את הפריסה מחדש? כל הכפולות הנוכחיות יוחלפו בפריסה אוטומטית מהתמונות שנבחרו.', 'בנייה מחדש'))) return;
    const src = pool.length ? pool : photoList!;
    await mutate((x) => ({ ...x, spreads: autoLayout(src, album!.sizeKey, client!.pkg.albumPages) }));
    setIdx(0); setSlot(null);
    toast('הפריסה נבנתה מחדש');
  }

  async function addSpread(after: number, copy = false) {
    const base = v!.spreads[after];
    const ns: Spread = copy && base ? { ...structuredClone(base), id: uid('sp'), note: undefined } : emptySpread('twoPage');
    await mutate((x) => ({ ...x, spreads: [...x.spreads.slice(0, after + 1), ns, ...x.spreads.slice(after + 1)] }));
    setIdx(after + 1); setSlot(null);
  }
  async function removeSpread(i: number) {
    if (v!.spreads.length <= 1) return;
    if (!(await confirm('למחוק את הכפולה? התמונות עצמן לא נמחקות.', 'מחיקה'))) return;
    await mutate((x) => ({ ...x, spreads: x.spreads.filter((_, k) => k !== i) }));
    setIdx(Math.max(0, i - 1)); setSlot(null);
  }
  async function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= v!.spreads.length) return;
    await mutate((x) => { const a = [...x.spreads]; [a[i], a[j]] = [a[j], a[i]]; return { ...x, spreads: a }; });
    setIdx(j);
  }

  async function send() {
    await db.albums.put({ ...album!, updatedAt: Date.now(), versions: album!.versions.map((x) => (x.n === v!.n ? { ...x, status: 'sent', sentAt: Date.now() } : x)) });
    await patchClient(client!.id, (x) => ({ stage: 9, albumSentAt: Date.now(), activity: log(x, `גרסה ${v!.n} של האלבום נשלחה לאישור`) }));
    setCompose(true);
  }
  async function reopen() {
    await db.albums.put({ ...album!, versions: album!.versions.map((x) => (x.n === v!.n ? { ...x, status: 'draft', sentAt: undefined } : x)) });
    toast('חזרה לעריכה');
  }
  async function newVersion() {
    const next: AlbumVersion = { n: v!.n + 1, createdAt: Date.now(), status: 'draft', spreads: structuredClone(v!.spreads).map((s) => ({ ...s, note: undefined })) };
    await db.albums.put({ ...album!, versions: [...album!.versions, next], updatedAt: Date.now() });
    toast(`נפתחה גרסה ${next.n}`);
  }

  async function runExport(mode: 'spreads' | 'pages') {
    setBusy('מכינה PDF…');
    try {
      const { exportAlbumPdf } = await import('../lib/exportPdf');
      const blob = await exportAlbumPdf({ album: album!, version: v!, photos, designs, mode, onProgress: (i, n) => setBusy(`מכינה PDF… ${i}/${n}`) });
      download(blob, `${client!.name} אלבום ${mode === 'spreads' ? 'כפולות' : 'עמודים'} גרסה ${v!.n}.pdf`);
      toast('ה-PDF ירד');
    } catch (e) { console.error(e); toast('הייצוא נכשל, נסי שוב', 'bad'); }
    setBusy(''); setExportOpen(false);
  }

  const activeSlotP = sp && slot !== null ? sp.slots[slot] : undefined;
  const fontOptions = [...BUILTIN_FONTS.map((f) => ({ family: f.family, label: f.label })), ...uploaded.map((f) => ({ family: f.family, label: `${f.family} (שלי)` }))];
  const suggestions = captions.filter((c) => c.types.length === 0 || c.types.includes(client.type)).slice(0, 8);
  const openCorrections = client.corrections.filter((k) => k.status === 'open');

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button className="btn btn-ghost btn-sm" onClick={() => nav(`/clients/${client.id}`)}><ArrowRight size={16} /> {client.name}</button>
        <h1 className="h-display text-2xl font-semibold">סטודיו האלבום</h1>
        <Chip tone={v.status === 'approved' ? 'good' : v.status === 'sent' ? 'warn' : v.status === 'changes' ? 'bad' : 'muted'}>
          גרסה {v.n} · {{ draft: 'בעריכה', sent: 'נשלחה לאישור', changes: 'הלקוחה ביקשה שינויים', approved: 'אושרה להדפסה' }[v.status]}
        </Chip>
        <div className="mr-auto flex flex-wrap items-center gap-2">
          <select className="input !w-auto !py-2" disabled={locked} value={album.sizeKey} onChange={(e) => patchAlbum({ sizeKey: e.target.value as AlbumSizeKey })}>
            {Object.entries(ALBUM_SIZES).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </select>
          <button className="btn btn-outline btn-sm" disabled={locked} onClick={rebuild}><Sparkles size={15} /> פריסה אוטומטית</button>
          <button className="btn btn-outline btn-sm" onClick={() => setExportOpen(true)}><FileDown size={15} /> PDF להדפסה</button>
          {!locked && <button className="btn btn-accent btn-sm" onClick={send}><Send size={15} /> שליחה לאישור</button>}
        </div>
      </div>

      {v.status === 'sent' && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-warn/10 p-3.5 text-sm"><span className="flex-1">הגרסה נשלחה ללקוחה וממתינה לתגובה, לכן היא נעולה לעריכה.</span><button className="btn btn-outline btn-sm" onClick={reopen}><Undo2 size={14} /> חזרה לעריכה</button></div>
      )}
      {v.status === 'changes' && (
        <div className="mb-4 rounded-2xl bg-bad/10 p-3.5 text-sm">
          <div className="flex flex-wrap items-center gap-3"><b className="flex-1">הלקוחה שלחה {openCorrections.length} הערות. ההערות מסומנות על הכפולות.</b><button className="btn btn-primary btn-sm" onClick={newVersion}>פתיחת גרסה {v.n + 1} לתיקונים</button></div>
        </div>
      )}
      {v.status === 'approved' && <div className="mb-4 rounded-2xl bg-good/10 p-3.5 text-sm text-good">האלבום אושר להדפסה. אפשר לייצא את קבצי ה-PDF.</div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[150px_minmax(0,1fr)_300px]">
        {/* רצועת כפולות */}
        <aside className="scroll-thin flex gap-2 overflow-x-auto pb-2 lg:max-h-[78vh] lg:flex-col lg:overflow-y-auto lg:overflow-x-visible">
          <button onClick={() => { setIdx('cover'); setSlot(null); }} className={`shrink-0 rounded-xl p-1.5 text-center ${idx === 'cover' ? 'bg-brand/10 ring-2 ring-accent' : 'bg-surface'}`}>
            <div className="mx-auto w-14 lg:w-16"><CoverView album={album} photos={photos} designs={designs} /></div>
            <div className="mt-1 text-[11px] font-medium">כריכה</div>
          </button>
          {v.spreads.map((s, i) => (
            <button key={s.id} onClick={() => { setIdx(i); setSlot(null); }} className={`relative shrink-0 rounded-xl p-1.5 text-center ${idx === i ? 'bg-brand/10 ring-2 ring-accent' : 'bg-surface'}`}>
              <div className="w-28 lg:w-full"><SpreadView spread={s} photos={photos} size={album.sizeKey} quality="thumb" showGutter={false} /></div>
              <div className="mt-1 text-[11px] text-muted">{i * 2 + 1} ו-{i * 2 + 2}</div>
              {s.note && <span className="absolute left-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-bad ring-2 ring-white" title="יש הערת לקוחה" />}
            </button>
          ))}
          {!locked && <button className="btn btn-outline btn-sm shrink-0" onClick={() => addSpread(v.spreads.length - 1)}><Plus size={14} /> כפולה</button>}
        </aside>

        {/* אזור עבודה */}
        <section className="min-w-0">
          {sp ? (
            <>
              {sp.note && <div className="mb-3 rounded-2xl border border-bad/30 bg-bad/8 p-3 text-sm"><b className="text-bad">הערת הלקוחה: </b>{sp.note}</div>}
              <div className="rounded-3xl bg-surface p-4 shadow-soft">
                <SpreadView spread={sp} photos={photos} size={album.sizeKey} onSlotClick={locked ? undefined : (k) => setSlot(k === slot ? null : k)} activeSlot={slot} fontFamily={sp.captionFont} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">כפולה {Number(idx) + 1} מתוך {v.spreads.length}</span>
                <span className="mx-1 text-line">|</span>
                <button className="btn btn-ghost btn-sm" disabled={locked || idx === 0} onClick={() => move(Number(idx), -1)}><ChevronUp size={15} /> קדימה</button>
                <button className="btn btn-ghost btn-sm" disabled={locked || Number(idx) === v.spreads.length - 1} onClick={() => move(Number(idx), 1)}><ChevronDown size={15} /> אחורה</button>
                <button className="btn btn-ghost btn-sm" disabled={locked} onClick={() => addSpread(Number(idx), true)}><Copy size={14} /> שכפול</button>
                <button className="btn btn-ghost btn-sm !text-bad" disabled={locked || v.spreads.length <= 1} onClick={() => removeSpread(Number(idx))}><Trash2 size={14} /> מחיקה</button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
                <span>{pagesNow} עמודים באלבום · בחבילה {client.pkg.albumPages}</span>
                {extraPages > 0 && <Chip tone="warn">{extraPages} עמודים מעל החבילה (אפשר להציע תוספת)</Chip>}
                {unused > 0 && <Chip tone="muted">{unused} תמונות נבחרות עוד לא באלבום</Chip>}
              </div>
            </>
          ) : (
            <div className="rounded-3xl bg-surface p-6 shadow-soft">
              <div className="mx-auto max-w-[340px]"><CoverView album={album} photos={photos} designs={designs} /></div>
              <div className="mx-auto mt-5 max-w-md space-y-3">
                <div><label className="label">טקסט כריכה (אם אין עיצוב שם)</label><input className="input" disabled={locked} value={album.coverText ?? ''} onChange={(e) => patchAlbum({ coverText: e.target.value })} /></div>
                <div>
                  <label className="label">עיצוב שם שקוף</label>
                  <select className="input" disabled={locked} value={album.coverNameDesignId ?? ''} onChange={(e) => patchAlbum({ coverNameDesignId: e.target.value || null })}>
                    <option value="">ללא (טקסט רגיל)</option>
                    {designs.filter((d) => d.kind === 'name').map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <p className="mt-1 text-xs text-muted">עיצובים נוצרים במסך <Link to={`/names?client=${client.id}`} className="underline">שמות וכיתובים</Link>. לבחירת תמונת כריכה: ללחוץ על תמונה בגלריה למטה.</p>
                </div>
              </div>
            </div>
          )}

          {/* גלריית בחירה */}
          <div className="mt-5 rounded-3xl bg-surface p-4 shadow-soft">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="h-display font-semibold">התמונות {slot !== null ? <span className="text-xs font-normal text-accent">· לחיצה מציבה במסגרת {slot + 1}</span> : <span className="text-xs font-normal text-muted">· לחיצה מציבה במסגרת הפנויה הבאה</span>}</h3>
              <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> כל התמונות</label>
            </div>
            {pool.length === 0 ? <p className="py-6 text-center text-sm text-muted">אין עדיין תמונות שנבחרו.</p> : (
              <div className="scroll-thin grid max-h-56 grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5 overflow-y-auto">
                {pool.map((p) => (
                  <button key={p.id} disabled={locked} onClick={() => place(p.id)} className="relative aspect-square overflow-hidden rounded-lg disabled:opacity-60" title={p.name}>
                    <img src={thumbUrl(p)} alt="" className="h-full w-full object-cover" loading="lazy" />
                    {usage.has(p.id) && <span className="absolute right-1 top-1 grid h-5 min-w-5 place-items-center rounded-full bg-good px-1 text-[10px] font-semibold text-white">{usage.get(p.id)}</span>}
                    {album.coverPhotoId === p.id && <span className="absolute bottom-1 left-1 rounded bg-brand px-1 text-[9px] text-white">כריכה</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* כלים */}
        <aside className="space-y-4">
          {sp && (
            <fieldset disabled={locked} className="space-y-4 disabled:opacity-60">
              <div className="rounded-2xl bg-surface p-4 shadow-soft">
                <h3 className="h-display mb-2 font-semibold">פריסה</h3>
                <div className="grid grid-cols-3 gap-2">
                  {LAYOUTS.map((l) => (
                    <button key={l.key} title={l.name} onClick={() => { setSpread(Number(idx), (s) => changeLayout(s, l.key)); setSlot(null); }}
                      className={`rounded-lg border p-1 ${sp.layout === l.key ? 'border-accent bg-accent/10' : 'border-line bg-bg hover:border-accent/50'}`}>
                      <svg viewBox="0 0 100 50" className="w-full">
                        {l.rects.map((r, i) => <rect key={i} x={(1 - r[0] - r[2]) * 100} y={r[1] * 50} width={r[2] * 100} height={r[3] * 50} fill="rgb(var(--brand))" opacity=".55" rx="1" />)}
                      </svg>
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 text-xs text-muted">{layoutOf(sp.layout).name}</div>
              </div>

              {activeSlotP?.photoId && slot !== null && (
                <div className="rounded-2xl bg-surface p-4 shadow-soft">
                  <h3 className="h-display mb-2 font-semibold">מסגרת {slot + 1}</h3>
                  <label className="label">זום</label>
                  <input type="range" min="1" max="2.5" step="0.05" className="w-full accent-[rgb(var(--accent))]" value={activeSlotP.zoom ?? 1}
                    onChange={(e) => setSpread(Number(idx), (s) => ({ ...s, slots: s.slots.map((p, j) => (j === slot ? { ...p, zoom: Number(e.target.value) } : p)) }))} />
                  <label className="label mt-2">מיקום אופקי</label>
                  <input type="range" min="0" max="100" className="w-full accent-[rgb(var(--accent))]" value={activeSlotP.fx ?? 50}
                    onChange={(e) => setSpread(Number(idx), (s) => ({ ...s, slots: s.slots.map((p, j) => (j === slot ? { ...p, fx: Number(e.target.value) } : p)) }))} />
                  <label className="label mt-2">מיקום אנכי</label>
                  <input type="range" min="0" max="100" className="w-full accent-[rgb(var(--accent))]" value={activeSlotP.fy ?? 50}
                    onChange={(e) => setSpread(Number(idx), (s) => ({ ...s, slots: s.slots.map((p, j) => (j === slot ? { ...p, fy: Number(e.target.value) } : p)) }))} />
                  <button className="btn btn-ghost btn-sm mt-2 !text-bad" onClick={() => setSpread(Number(idx), (s) => ({ ...s, slots: s.slots.map((p, j) => (j === slot ? { photoId: null } : p)) }))}>הסרת התמונה מהמסגרת</button>
                </div>
              )}

              <div className="rounded-2xl bg-surface p-4 shadow-soft">
                <h3 className="h-display mb-2 font-semibold">כיתוב</h3>
                <input className="input" value={sp.caption ?? ''} placeholder="כיתוב קצר בתחתית הכפולה" onChange={(e) => setSpread(Number(idx), (s) => ({ ...s, caption: e.target.value }))} />
                <select className="input mt-2" value={sp.captionFont ?? ''} onChange={(e) => setSpread(Number(idx), (s) => ({ ...s, captionFont: e.target.value || undefined }))}>
                  <option value="">פונט ברירת מחדל</option>
                  {fontOptions.map((f) => <option key={f.family} value={f.family}>{f.label}</option>)}
                </select>
                {suggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {suggestions.map((c) => <button key={c.id} className="chip bg-ink/5 hover:bg-accent/15" onClick={() => setSpread(Number(idx), (s) => ({ ...s, caption: c.text }))}>{c.text}</button>)}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-surface p-4 shadow-soft">
                <h3 className="h-display mb-2 font-semibold">רקע</h3>
                <div className="flex flex-wrap gap-2">
                  {BGS.map((c) => <button key={c} aria-label={c} onClick={() => setSpread(Number(idx), (s) => ({ ...s, bg: c }))} className={`h-8 w-8 rounded-full border ${(sp.bg ?? BGS[0]) === c ? 'ring-2 ring-accent ring-offset-2' : 'border-line'}`} style={{ background: c }} />)}
                </div>
              </div>
            </fieldset>
          )}
          <div className="rounded-2xl bg-bg p-3 text-xs leading-5 text-muted">
            הכול נשמר אוטומטית. אחרי שליחה לאישור הגרסה ננעלת, ותיקונים נעשים בגרסה חדשה כך שההיסטוריה נשמרת. מותג: {brand.name}
          </div>
        </aside>
      </div>

      <Modal open={exportOpen} onClose={() => !busy && setExportOpen(false)} title="PDF להדפסה"
        footer={busy ? <span className="text-sm text-muted">{busy}</span> : <button className="btn btn-ghost" onClick={() => setExportOpen(false)}>סגירה</button>}>
        <p className="mb-3 text-sm leading-6 text-muted">גודל מדויק ({ALBUM_SIZES[album.sizeKey].label}), 150 נקודות לאינץ׳. כריכה ראשונה ואחריה התוכן. בלי בלידים: אם בית הדפוס דורש, מומלץ לשאול אותו על המפרט לפני שליחה.</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button className="btn btn-primary" disabled={!!busy} onClick={() => runExport('spreads')}>כפולות (עמוד אחד לכל כפולה)</button>
          <button className="btn btn-outline" disabled={!!busy} onClick={() => runExport('pages')}>עמודים בודדים</button>
        </div>
      </Modal>
      {confirmNode}
      <Composer open={compose} onClose={() => setCompose(false)} client={client} templateId={v.n > 1 ? 'm_album_v2' : 'm_album'} />
    </div>
  );
}
