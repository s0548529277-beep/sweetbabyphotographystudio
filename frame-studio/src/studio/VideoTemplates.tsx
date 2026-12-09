import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Music, Pause, Play, Video } from 'lucide-react';
import type { Brand, Client } from '../lib/types';
import { TEMPLATES, TEMPLATE_SECONDS, buildPlan, defaultsFor, ensureVideoFonts, tplById } from '../lib/videoTemplates';
import { placeholderImgs, renderPlan, type Assets, type Img, type TplInput } from '../lib/videoScenes';
import { bufferToWav, getMusic } from '../lib/videoMusic';
import { VIDEO_FORMATS, VIDEO_QUALITY, pickRecorderType, recordCanvas } from '../lib/videoMaker';
import { encodeMp4, prepareAudio, probeMp4 } from '../lib/videoEncode';
import { hebFull } from '../lib/hebrew';
import { download } from '../lib/images';
import { Chip, Progress, useToast } from '../components/ui';

const THUMB_T: Record<string, number> = { lullaby: 6, polaroid: 17, cinema: 10, collage: 14.5, reel: 9, film: 8, dream: 6, birthday: 9, wall: 19, halaka: 7, rec: 13.5, kinetic: 15, flashw: 16, goldblk: 13, rose: 9.5, ocean: 10.5, ember: 22, forest: 15, neon: 14.4, bronze: 14, freeze: 7.5, tunnel: 12.8, kaleido: 9, palette: 8 };
const PREVIEW_W = 270;

interface Props { client?: Client; brand: Brand; imgs: ImageBitmap[]; logo: ImageBitmap | null; photoCount: number }

function Thumb({ id, input, imgs, fonts, active, onClick }: { id: string; input: TplInput; imgs: Img[]; fonts: number; active: boolean; onClick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const meta = tplById(id);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const W = 150, H = 267; c.width = W; c.height = H;
    const plan = buildPlan(id, { ...input, ...defaultsFor(id, input.gender, input.name) });
    renderPlan(c.getContext('2d')!, W, H, THUMB_T[id] ?? 8, plan, { imgs, logo: null, brand: '', phone: '' }, input);
  }, [id, input.name, input.nameEn, input.gender, input.date, input.age, imgs, fonts]);
  return (
    <button onClick={onClick} className={`overflow-hidden rounded-xl border-2 text-start transition ${active ? 'border-accent shadow-soft' : 'border-transparent hover:border-line'}`}>
      <canvas ref={ref} className="block aspect-[9/16] w-full bg-bg" />
      <div className="bg-surface p-2">
        <div className="text-sm font-semibold">{meta.name}</div>
        <div className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-muted">{meta.blurb}</div>
      </div>
    </button>
  );
}

export default function VideoTemplates({ client, brand, imgs, logo, photoCount }: Props) {
  const toast = useToast();
  const [tplId, setTplId] = useState('lullaby');
  const [fam, setFam] = useState<'all' | 'kinetic' | 'classic' | 'insta'>('all');
  const tpl = tplById(tplId);
  const [gender, setGender] = useState<'boy' | 'girl'>(client?.baby.gender ?? 'boy');
  const [name, setName] = useState(client?.baby.nameHe ?? '');
  const [nameEn, setNameEn] = useState(client?.baby.nameEn ?? '');
  const [date, setDate] = useState('');
  const [age, setAge] = useState(tpl.defaultAge ?? '');
  const [lines, setLines] = useState(() => defaultsFor('lullaby', 'boy'));
  const [formatId, setFormatId] = useState('story');
  const [qualityId, setQualityId] = useState<'fast' | 'hq'>('fast');
  const [musicMode, setMusicMode] = useState<'tpl' | 'file' | 'none'>('tpl');
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [vol, setVol] = useState(0.85);
  const musicRef = useRef<HTMLInputElement>(null);
  const [fonts, setFonts] = useState(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioOn, setAudioOn] = useState(true);
  const [busy, setBusy] = useState<{ p: number } | null>(null);
  const [musicState, setMusicState] = useState<'idle' | 'busy' | 'ready'>('idle');
  const abort = useRef<AbortController | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recorder = useMemo(() => pickRecorderType(), []);
  const format = VIDEO_FORMATS.find((f) => f.id === formatId)!;
  const quality = VIDEO_QUALITY.find((q) => q.id === qualityId)!;

  useEffect(() => { ensureVideoFonts().then(() => setFonts((n) => n + 1)); }, []);
  // כיתובי ברירת מחדל כשמחליפים תבנית או מין
  useEffect(() => { setLines(defaultsFor(tplId, gender, name)); setAge(tplById(tplId).defaultAge ?? ''); setT(0); setPlaying(false); }, [tplId, gender]);
  useEffect(() => { if (client) { setName((n) => n || client.baby.nameHe || ''); setNameEn((n) => n || client.baby.nameEn || ''); if (client.baby.gender) setGender(client.baby.gender); } }, [client?.id]);
  // הכנת המוזיקה של התבנית ברקע
  useEffect(() => {
    if (musicMode !== 'tpl') return;
    let dead = false; setMusicState('busy');
    getMusic(tpl.music).then(() => { if (!dead) setMusicState('ready'); }).catch(() => { if (!dead) setMusicState('idle'); });
    return () => { dead = true; };
  }, [tpl.music, musicMode]);

  const input: TplInput = useMemo(() => ({ name: name.trim() || 'נועם', nameEn: nameEn.trim(), gender, date: date.trim(), age: age.trim(), line1: lines.line1, line2: lines.line2, line3: lines.line3 }), [name, nameEn, gender, date, age, lines]);
  const shown: Img[] = useMemo(() => (imgs.length ? imgs : placeholderImgs(tpl.theme, 8)), [imgs, tpl.theme]);
  const assets: Assets = useMemo(() => ({ imgs: shown, logo, brand: brand.name, phone: brand.phone }), [shown, logo, brand.name, brand.phone]);
  const plan = useMemo(() => buildPlan(tplId, input), [tplId, input]);
  const pw = PREVIEW_W, ph = Math.round((PREVIEW_W * format.h) / format.w);

  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    c.width = pw; c.height = ph;
    renderPlan(c.getContext('2d')!, pw, ph, t, plan, assets, input);
  }, [t, plan, assets, input, pw, ph, fonts]);

  // ניגון תצוגה (עם פס הקול של התבנית כשהוא מוכן)
  const audioRef = useRef<{ ctx: AudioContext; src: AudioBufferSourceNode } | null>(null);
  const stopAudio = () => { try { audioRef.current?.src.stop(); audioRef.current?.ctx.close(); } catch { /* נעצר */ } audioRef.current = null; };
  useEffect(() => {
    if (!playing) { stopAudio(); return; }
    let id = 0; const t0 = performance.now() - t * 1000;
    if (audioOn && musicMode === 'tpl') {
      getMusic(tpl.music).then((buf) => {
        if (audioRef.current) return;
        const ctx = new AudioContext(); const src = ctx.createBufferSource(); src.buffer = buf; const g = ctx.createGain(); g.gain.value = vol; src.connect(g).connect(ctx.destination);
        const off = (performance.now() - t0) / 1000; if (off < buf.duration) { src.start(0, off); audioRef.current = { ctx, src }; }
      });
    }
    const tick = () => { const now = (performance.now() - t0) / 1000; if (now >= TEMPLATE_SECONDS) { setT(0); setPlaying(false); return; } setT(now); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); stopAudio(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const setL = (k: 'line1' | 'line2' | 'line3', v: string) => setLines((l) => ({ ...l, [k]: v }));
  const bday = client?.baby.gregorianBirth, shoot = client?.shootDate;

  async function make() {
    if (!imgs.length) { toast('צריך לפחות תמונה אחת. בחרי לקוחה או העלי תמונות.', 'bad'); return; }
    if (photoCount > imgs.length) { toast('התמונות עדיין נטענות, נסי שוב בעוד רגע', 'bad'); return; }
    if (!name.trim()) { toast('כתבי את שם הילד כדי שיופיע בסרטון', 'bad'); return; }
    setPlaying(false); abort.current = new AbortController(); setBusy({ p: 0 });
    try {
      await ensureVideoFonts();
      const W = Math.round((format.w * quality.scale) / 2) * 2, H = Math.round((format.h * quality.scale) / 2) * 2;
      let audio: AudioBuffer | null = null;
      if (musicMode === 'tpl') audio = await getMusic(tpl.music);
      else if (musicMode === 'file' && musicFile) { const ac = new AudioContext(); audio = await ac.decodeAudioData(await musicFile.arrayBuffer()); void ac.close(); }
      const draw = (c: CanvasRenderingContext2D, tt: number) => renderPlan(c, W, H, tt, plan, assets, input);
      const signal = abort.current.signal;
      let blob: Blob | null = null, ext: 'mp4' | 'webm' = 'mp4';
      const probe = await probeMp4(W, H, quality.bps, !!audio);
      if (probe.ok) {
        try {
          const prepared = audio ? await prepareAudio(audio, TEMPLATE_SECONDS, vol, musicMode === 'file', musicMode === 'file') : null;
          blob = await encodeMp4({ W, H, total: TEMPLATE_SECONDS, bps: quality.bps, probe, draw, audio: prepared, onProgress: (p) => setBusy({ p }), signal });
        } catch (e) { if (signal.aborted) throw e; console.warn('קידוד מהיר נכשל, עוברת להקלטה', e); blob = null; setBusy({ p: 0 }); }
      }
      if (!blob) {
        const r = await recordCanvas({ W, H, total: TEMPLATE_SECONDS, bps: quality.bps, audio: musicMode === 'tpl' ? audio : null, music: musicMode === 'file' ? musicFile : null, musicVol: vol, draw, onProgress: (p) => setBusy({ p }), signal });
        blob = r.blob; ext = r.ext;
      }
      download(blob, `${name.trim().replace(/[\\/:*?"<>|]/g, '')} - ${tpl.name}.${ext}`);
      toast(`הסרטון מוכן והורד (${(blob.size / 1048576).toFixed(1)} מ״ב, ${ext.toUpperCase()})`);
    } catch (e) { if (!abort.current?.signal.aborted) toast((e as Error).message || 'יצירת הסרטון נכשלה', 'bad'); }
    setBusy(null);
  }

  async function saveMusic() {
    const buf = await getMusic(tpl.music);
    download(bufferToWav(buf), `${tpl.name} - פס קול.wav`);
  }

  return (
    <div className="space-y-4">
      <div className="card p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="text-sm font-semibold">בחרי תבנית</div>
          {([['all', 'כולן (' + TEMPLATES.length + ')'], ['insta', 'אינסטגרם ורילס — יצירות מקוריות'], ['kinetic', 'קינטיות — טיפוגרפיה, מסך מצלמה ותנועה'], ['classic', 'קלאסיות — רכות וחמות']] as const).map(([k, l]) => <button key={k} onClick={() => setFam(k)} className={`rounded-full px-3 py-1 text-xs font-medium ${fam === k ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{l}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {TEMPLATES.filter((m) => fam === 'all' || (m.family ?? 'classic') === fam).map((m) => <Thumb key={m.id} id={m.id} input={input} imgs={shown} fonts={fonts} active={m.id === tplId} onClick={() => setTplId(m.id)} />)}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="card flex flex-col items-center gap-3 bg-ink/5 p-4">
          <canvas ref={canvasRef} className="rounded-md shadow-soft" style={{ width: pw, height: ph }} />
          <div className="flex w-full max-w-[270px] flex-col gap-2">
            <button className="btn btn-outline btn-sm" onClick={() => setPlaying((p) => !p)}>{playing ? <><Pause size={14} /> עצירה</> : <><Play size={14} /> תצוגה מקדימה</>}</button>
            <input type="range" dir="ltr" min={0} max={TEMPLATE_SECONDS} step={0.05} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} className="w-full accent-[rgb(var(--brand))]" aria-label="מיקום בסרטון" />
            <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={audioOn} onChange={(e) => setAudioOn(e.target.checked)} /> עם פס הקול בתצוגה</label>
            <div className="text-center text-xs text-muted">{tpl.name} · 30 שניות · {tpl.bpm} פעימות לדקה</div>
          </div>
        </div>

        <div className="card space-y-4 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><div className="label">שם הילד/ה (עברית)</div><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="למשל נועם" /></div>
            <div><div className="label">שם באנגלית (לא חובה)</div><input className="input" dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Noam" /></div>
            <div>
              <div className="label">בן או בת (לדקדוק של הכיתובים)</div>
              <div className="flex gap-1.5">{([['boy', 'בן'], ['girl', 'בת']] as const).map(([k, l]) => <button key={k} onClick={() => setGender(k)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${gender === k ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{l}</button>)}</div>
            </div>
            {tpl.usesAge && <div><div className="label">גיל (מספר)</div><input className="input" dir="ltr" value={age} onChange={(e) => setAge(e.target.value)} placeholder={tpl.defaultAge} /></div>}
            <div className="sm:col-span-2">
              <div className="label">תאריך (לא חובה)</div>
              <div className="flex flex-wrap items-center gap-2">
                <input className="input !w-auto min-w-[200px] flex-1" value={date} onChange={(e) => setDate(e.target.value)} placeholder="למשל כ״ב בתשרי תשפ״ז" />
                {bday && <button className="btn btn-outline btn-sm" onClick={() => setDate(hebFull(bday))}>תאריך הלידה</button>}
                {shoot && <button className="btn btn-outline btn-sm" onClick={() => setDate(hebFull(shoot))}>תאריך הצילום</button>}
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-line pt-3">
            <div className="flex items-center justify-between"><div className="label !mb-0">כיתובים</div><button className="btn btn-ghost btn-sm" onClick={() => setLines(defaultsFor(tplId, gender, name))}>איפוס לברירת מחדל</button></div>
            <input className="input" value={lines.line1} onChange={(e) => setL('line1', e.target.value)} placeholder="כיתוב בעברית" aria-label="כיתוב ראשון" />
            <input className="input" dir="auto" value={lines.line2} onChange={(e) => setL('line2', e.target.value)} placeholder="כיתוב באנגלית או ברכה" aria-label="כיתוב שני" />
            <input className="input" value={lines.line3} onChange={(e) => setL('line3', e.target.value)} placeholder="כיתוב נוסף" aria-label="כיתוב שלישי" />
          </div>

          <div className="space-y-2 border-t border-line pt-3">
            <div className="label">פס קול</div>
            <div className="flex flex-wrap gap-1.5">
              {([['tpl', 'המוזיקה של התבנית'], ['file', 'קובץ שמע שלי'], ['none', 'בלי מוזיקה']] as const).map(([k, l]) => <button key={k} onClick={() => { setMusicMode(k); if (k === 'file' && !musicFile) musicRef.current?.click(); }} className={`rounded-full px-3 py-1 text-xs font-medium ${musicMode === k ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{l}</button>)}
            </div>
            <input ref={musicRef} type="file" accept="audio/*" hidden onChange={(e) => { setMusicFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
            {musicMode === 'tpl' && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <Chip tone={musicState === 'ready' ? 'good' : 'muted'}>{musicState === 'ready' ? 'הפס קול מוכן' : 'מכינה את הפס קול (כמה שניות)…'}</Chip>
                <span>מוזיקה מקורית שנוצרה בקוד, בלי זכויות יוצרים. הסיום מסונכרן לעליית הלוגו.</span>
                <button className="btn btn-ghost btn-sm" disabled={musicState !== 'ready'} onClick={saveMusic}><Download size={13} /> הורדת הפס קול בלבד</button>
              </div>
            )}
            {musicMode === 'file' && <div className="flex items-center gap-2 text-sm"><Music size={14} /><span className="truncate" dir="auto">{musicFile?.name ?? 'לא נבחר קובץ'}</span><button className="btn btn-outline btn-sm mr-auto" onClick={() => musicRef.current?.click()}>בחירת קובץ</button></div>}
            {musicMode !== 'none' && <div><div className="label">עוצמה: {Math.round(vol * 100)}%</div><input type="range" dir="ltr" min={0.1} max={1} step={0.05} value={vol} onChange={(e) => setVol(Number(e.target.value))} className="w-full accent-[rgb(var(--brand))]" /></div>}
          </div>

          <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
            <div><div className="label">פורמט</div><div className="flex flex-wrap gap-1.5">{VIDEO_FORMATS.map((f) => <button key={f.id} onClick={() => setFormatId(f.id)} className={`rounded-full px-3 py-1 text-xs font-medium ${formatId === f.id ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{f.label}</button>)}</div></div>
            <div><div className="label">איכות</div><div className="flex gap-1.5">{VIDEO_QUALITY.map((q) => <button key={q.id} onClick={() => setQualityId(q.id)} className={`rounded-full px-3 py-1 text-xs font-medium ${qualityId === q.id ? 'bg-brand text-brand-ink' : 'bg-ink/5 text-ink/70'}`}>{q.label}</button>)}</div></div>
          </div>

          <div className="border-t border-line pt-3">
            {busy ? (
              <div className="space-y-2">
                <div className="text-sm font-medium">יוצרת את הסרטון… {Math.round(busy.p * 100)}%</div>
                <Progress value={Math.round(busy.p * 100)} max={100} />
                <p className="text-xs text-muted">הסרטון נבנה פריים אחרי פריים. אם הדפדפן לא תומך בקידוד מהיר, הוא מוקלט בזמן אמת (30 שניות), ואז צריך להשאיר את הלשונית פתוחה ופעילה.</p>
                <button className="btn btn-outline btn-sm" onClick={() => abort.current?.abort()}>ביטול</button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button className="btn btn-primary" disabled={!recorder || !imgs.length || (musicMode === 'tpl' && musicState !== 'ready')} onClick={make}><Video size={16} /> יצירת הסרטון והורדה</button>
                <span className="text-xs text-muted">{!imgs.length ? 'בחרי לקוחה או העלי תמונות כדי ליצור.' : recorder ? 'ייצא כקובץ MP4. היצירה לוקחת בערך חצי דקה.' : 'הדפדפן הזה לא יודע להקליט וידאו. פתחי ב-Chrome או Edge.'}</span>
              </div>
            )}
            <p className="mt-2 text-[11px] text-muted">התמונות חוזרות בסבב אם יש פחות מהדרוש בתבנית. 8 עד 12 תמונות נותנות את התוצאה הטובה ביותר. הלוגו והטלפון בסוף נלקחים מהגדרות הסטודיו.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
