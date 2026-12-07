import { useEffect, useRef, useState } from 'react';
import { Download, Save, Sparkles, Upload } from 'lucide-react';
import { applyLutRgba, chooseStyle, evaluateBundleAsync, evaluateStyle, learnBundle, lumaCorrelation, meanDeltaE, rawFeatures, SAMPLE_SIZE, type SamplePair, type StyleBundle } from '../lib/styleCore';
import { lutToCube, makeProcessor, normalizeParams, resampleLut } from '../lib/editCore';
import { decodeSquare, decodeToImageData } from '../lib/studioImage';
import { assetFromBundle } from '../lib/looks';
import { db } from '../lib/db';
import { download } from '../lib/images';
import { Chip, Progress, useToast } from '../components/ui';

const stem = (n: string) => n.replace(/\.[^.]+$/, '').toLowerCase().replace(/[\s_-]*(edit|edited|ערוך|ערוכה|final|after|אחרי|copy|עותק|\(\d+\))$/i, '').trim();

interface PairFile { key: string; raw: File; fin: File }

function Preview({ raw, fin, bundle }: { raw: File; fin: File; bundle: StyleBundle }) {
  const a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null), c = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let dead = false;
    (async () => {
      const r = await decodeToImageData(raw, 460);
      const f = await decodeToImageData(fin, 460);
      const lut = bundle.luts[chooseStyle(bundle, rawFeatures(await decodeSquare(raw, SAMPLE_SIZE)))];
      if (dead) return;
      const draw = (cv: HTMLCanvasElement | null, d: ImageData, w: number, h: number) => { if (!cv) return; cv.width = w; cv.height = h; cv.getContext('2d')!.putImageData(d, 0, 0); };
      draw(a.current, r.data, r.w, r.h);
      const out = new ImageData(r.w, r.h);
      makeProcessor(normalizeParams({ look: 'x', lookAmount: 100 }), lut)(r.data.data, out.data, r.w, r.h);
      draw(b.current, out, r.w, r.h);
      draw(c.current, f.data, f.w, f.h);
    })();
    return () => { dead = true; };
  }, [raw, fin, bundle]);
  return (
    <div className="grid grid-cols-3 gap-2 text-center text-xs">
      <div><canvas ref={a} className="w-full rounded-lg bg-bg" /><div className="mt-1 text-muted">המקור</div></div>
      <div><canvas ref={b} className="w-full rounded-lg bg-bg" /><div className="mt-1 font-semibold text-brand">הסגנון שנלמד</div></div>
      <div><canvas ref={c} className="w-full rounded-lg bg-bg" /><div className="mt-1 text-muted">העריכה שלך</div></div>
    </div>
  );
}

export default function StyleLab() {
  const toast = useToast();
  const rawRef = useRef<HTMLInputElement>(null), finRef = useRef<HTMLInputElement>(null);
  const [raws, setRaws] = useState<File[]>([]);
  const [fins, setFins] = useState<File[]>([]);
  const [name, setName] = useState('הסגנון שלי');
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState({ done: 0, total: 0 });
  interface Rep { used: number; skipped: string[]; rawErr: number; err: number; k: number; byK: { k: number; err: number }[]; loo: boolean }
  const [rep, setRep] = useState<Rep | null>(null);
  const [bundle, setBundle] = useState<StyleBundle | null>(null);
  const [cubeIdx, setCubeIdx] = useState(0);
  const [usedFiles, setUsedFiles] = useState<PairFile[]>([]);
  const [pick, setPick] = useState(0);

  const map = new Map(fins.map((f) => [stem(f.name), f]));
  const pairs: PairFile[] = raws.flatMap((r) => { const f = map.get(stem(r.name)); return f ? [{ key: stem(r.name), raw: r, fin: f }] : []; });
  const unmatched = raws.length - pairs.length;

  async function learn() {
    if (pairs.length < 2) { toast('צריך לפחות שני זוגות (לפני ואחרי באותו שם קובץ)', 'bad'); return; }
    setBusy('קוראת את התמונות…'); setRep(null); setBundle(null);
    const samples: SamplePair[] = [];
    const kept: PairFile[] = [];
    const skipped: string[] = [];
    setProg({ done: 0, total: pairs.length });
    let done = 0;
    for (const p of pairs) {
      try {
        const raw = await decodeSquare(p.raw, SAMPLE_SIZE), fin = await decodeSquare(p.fin, SAMPLE_SIZE);
        const corr = lumaCorrelation(raw, fin);
        if (corr < 0.45) skipped.push(`${p.raw.name} (נראה כמו תמונה שונה או חתוכה)`);
        else { samples.push({ name: p.raw.name, raw, fin }); kept.push(p); }
      } catch { skipped.push(`${p.raw.name} (לא נקרא)`); }
      setProg({ done: ++done, total: pairs.length });
      await new Promise((r) => setTimeout(r, 0));
    }
    if (samples.length < 2) { setBusy(null); toast('פחות משני זוגות תקינים. בדקי שהאחרי הוא אותה תמונה כמו הלפני, בלי חיתוך.', 'bad'); return; }
    setBusy('לומדת את הסגנון…');
    await new Promise((r) => setTimeout(r, 30));
    const SIZE_FINAL = 25;
    let report: Rep;
    let k = 1;
    if (samples.length >= 8) {
      // מספיק זוגות: בודקים אם כדאי כמה סגנונות לפי סוג הצילום (בדיקת "אחד בחוץ" אמיתית)
      setProg({ done: 0, total: 1 });
      const r = await evaluateBundleAsync(samples, 4, 17, (d, t) => setProg({ done: d, total: t }));
      k = r.k;
      report = { used: samples.length, skipped, rawErr: r.rawErr, err: r.err, k, byK: r.byK, loo: true };
    } else {
      const r = evaluateStyle(samples, 17);
      let rawErr = r.rawErr, err = r.styledErr;
      if (!r.loo) {
        // פחות משלושה זוגות: אי אפשר לבדוק על תמונה שלא נלמדה, ולכן מודדים על אותם זוגות
        const l = learnBundle(samples, 1, 17).luts[0];
        rawErr = 0; err = 0;
        for (const sm of samples) { rawErr += meanDeltaE(sm.raw, sm.fin); err += meanDeltaE(applyLutRgba(l, sm.raw), sm.fin); }
        rawErr /= samples.length; err /= samples.length;
      }
      report = { used: samples.length, skipped, rawErr, err, k: 1, byK: [{ k: 1, err }], loo: r.loo };
    }
    const learned = learnBundle(samples, k, SIZE_FINAL);
    setRep(report); setBundle(learned); setUsedFiles(kept); setPick(0); setCubeIdx(0); setBusy(null);
  }

  async function saveLook() {
    if (!bundle || !rep) return;
    await db.looks.put(assetFromBundle(bundle, name.trim() || 'הסגנון שלי', rep.used));
    toast('הסגנון נשמר. בסטודיו העריכה, בלשונית "לוקים", אפשר להחיל אותו בלחיצה אחת על סדרה.');
  }

  function exportCube() {
    if (!bundle) return;
    const t = (name.trim() || 'My Style') + (bundle.luts.length > 1 ? ` - type ${cubeIdx + 1}` : '');
    download(new Blob([lutToCube(resampleLut(bundle.luts[cubeIdx], 33), t)], { type: 'text/plain' }), `${t.replace(/[^\w֐-׿ -]/g, '')}.cube`);
  }

  const better = rep && rep.err < rep.rawErr * 0.8;
  const verdict = !rep ? '' : better
    ? 'הסגנון קרוב לעריכה שלך יותר מהמקור הלא-ערוך.'
    : 'הסגנון לא קרוב מספיק לעריכה שלך. כנראה שהעריכה משתנה בין תמונות, או שיש בה הרבה רטוש מקומי. אפשר לנסות עם יותר זוגות מאותו סוג צילום.';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="h-display text-xl font-semibold">עריכה בסגנון שלי</h2>
        <p className="mt-0.5 text-sm text-muted">מעלים תמונות לפני ואחרי שערכת בעצמך, והמערכת לומדת את הצבע והגוון שלך ומחילה אותם על סדרות חדשות.</p>
      </div>

      <div className="card p-4 text-sm">
        <div className="font-semibold">איך זה עובד, ומה אפשר לצפות</div>
        <ul className="mt-2 list-disc space-y-1 pr-5 text-ink/80">
          <li>הלפני והאחרי צריכים להיות באותו שם קובץ (אפשר עם סיומת כמו edit או ערוך), ובאותו פריים בלי חיתוך.</li>
          <li>מומלץ 8 זוגות ומעלה מאותו סוג צילום (למשל רק ניו בורן או רק חוץ).</li>
          <li>הלמידה היא של צבע וגוון כלליים בלבד. היא לא עושה רטוש עור, ניקוי כתמים או חיתוך.</li>
          <li>בסוף מוצגת בדיקה כנה: כמה הסגנון קרוב לעריכה שלך לעומת התמונה הלא-ערוכה.</li>
        </ul>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between"><span className="font-semibold">לפני (המקור)</span><Chip tone="muted">{raws.length} קבצים</Chip></div>
          <input ref={rawRef} type="file" multiple accept="image/*" hidden onChange={(e) => { setRaws([...(e.target.files ?? [])]); e.target.value = ''; setRep(null); setBundle(null); }} />
          <button className="btn btn-outline btn-sm" onClick={() => rawRef.current?.click()}><Upload size={14} /> בחירת קבצי לפני</button>
        </div>
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between"><span className="font-semibold">אחרי (הערוכות שלך)</span><Chip tone="muted">{fins.length} קבצים</Chip></div>
          <input ref={finRef} type="file" multiple accept="image/*" hidden onChange={(e) => { setFins([...(e.target.files ?? [])]); e.target.value = ''; setRep(null); setBundle(null); }} />
          <button className="btn btn-outline btn-sm" onClick={() => finRef.current?.click()}><Upload size={14} /> בחירת קבצי אחרי</button>
        </div>
      </div>

      {(raws.length > 0 || fins.length > 0) && (
        <div className="card flex flex-wrap items-center gap-3 p-4">
          <Chip tone={pairs.length >= 8 ? 'good' : pairs.length >= 3 ? 'warn' : 'bad'}>{pairs.length} זוגות תואמים</Chip>
          {unmatched > 0 && <span className="text-xs text-muted">{unmatched} קבצי לפני בלי אחרי באותו שם</span>}
          <input className="input !w-48" value={name} onChange={(e) => setName(e.target.value)} placeholder="שם הסגנון" aria-label="שם הסגנון" />
          <button className="btn btn-primary mr-auto" disabled={!!busy || pairs.length < 2} onClick={learn}><Sparkles size={16} /> {busy ?? 'למדי את הסגנון'}</button>
          {busy && <div className="w-full"><Progress value={prog.done} max={prog.total} /></div>}
        </div>
      )}

      {rep && bundle && (
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Chip tone={better ? 'good' : 'warn'}>{better ? 'הסגנון עובד' : 'הסגנון חלש'}</Chip>
            <span className="text-sm">{verdict}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-bg p-3 text-center"><div className="text-xs text-muted">סטייה מהעריכה שלך, ללא סגנון</div><div className="h-display text-2xl font-semibold">{rep.rawErr.toFixed(1)}</div></div>
            <div className="rounded-xl bg-bg p-3 text-center"><div className="text-xs text-muted">סטייה עם הסגנון</div><div className="h-display text-2xl font-semibold text-brand">{rep.err.toFixed(1)}</div></div>
            <div className="rounded-xl bg-bg p-3 text-center"><div className="text-xs text-muted">{rep.loo ? 'נבדק על תמונות שלא נלמדו (אחד בחוץ)' : 'נבדק על אותן תמונות (מעט זוגות)'}</div><div className="h-display text-2xl font-semibold">{rep.used} זוגות</div></div>
          </div>
          {rep.byK.length > 1 && (
            <div className="rounded-xl bg-bg p-3 text-xs">
              <div className="mb-1 font-semibold">{rep.k > 1 ? `נבחרו ${rep.k} סוגי סצנה` : 'נבחר לוק אחד לכל הסדרה'}</div>
              <div className="text-muted">המערכת בדקה כמה סגנונות כדאי ללמוד, לפי סוג הצילום (למשל חוץ מול סטודיו). הסטייה שנמדדה לכל אפשרות: {rep.byK.map((c) => `${c.k === 1 ? 'לוק אחד' : `${c.k} סוגים`} ${c.err.toFixed(1)}`).join(' · ')}.
                {rep.k > 1 && ` בצילום של תמונה חדשה היא תזהה לאיזה סוג היא שייכת ותחיל את הלוק שלו (תמונות בסדרה: ${bundle.counts.join(' / ')}).`}</div>
            </div>
          )}
          <p className="text-[11px] text-muted">הסטייה נמדדת ב-ΔE ממוצע (CIE76). נמוך יותר הוא קרוב יותר לעריכה שלך. מתחת ל-3 כמעט לא רואים הבדל.</p>
          {rep.skipped.length > 0 && <div className="rounded-xl bg-warn/10 p-3 text-xs text-warn">דילגתי על {rep.skipped.length} זוגות: {rep.skipped.slice(0, 4).join(', ')}{rep.skipped.length > 4 ? '…' : ''}</div>}
          {usedFiles.length > 0 && (
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs">
                <span className="text-muted">תצוגה על תמונה:</span>
                <select className="input !w-auto" value={pick} onChange={(e) => setPick(Number(e.target.value))}>
                  {usedFiles.map((p, i) => <option key={p.key} value={i}>{p.raw.name}</option>)}
                </select>
              </div>
              <Preview raw={usedFiles[pick].raw} fin={usedFiles[pick].fin} bundle={bundle} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={saveLook}><Save size={16} /> שמירה כלוק בסטודיו העריכה</button>
            {bundle.luts.length > 1 && (
              <select className="input !w-auto" value={cubeIdx} onChange={(e) => setCubeIdx(Number(e.target.value))} aria-label="סוג להורדה">
                {bundle.luts.map((_, j) => <option key={j} value={j}>סוג {j + 1}</option>)}
              </select>
            )}
            <button className="btn btn-outline" onClick={exportCube}><Download size={16} /> הורדה כקובץ CUBE (ל-Evoto ופוטושופ)</button>
          </div>
        </div>
      )}
      {!raws.length && !fins.length && <div className="rounded-xl2 border border-dashed border-line p-8 text-center text-sm text-muted">בחרי קבצי לפני וקבצי אחרי כדי להתחיל. אפשר גם להוריד את העריכות מהמחשב ולהעלות כאן את כל התיקייה.</div>}
        </div>
  );
}
