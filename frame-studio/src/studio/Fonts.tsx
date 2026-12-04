import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Star, Trash2, Upload } from 'lucide-react';
import { db, getKV, setKV } from '../lib/db';
import { registerFont, useBrand } from '../brand';
import { BUILTIN_FONTS } from '../lib/builtinFonts';
import { uid } from '../lib/images';
import type { Brand, FontAsset } from '../lib/types';
import { Chip, Empty, useConfirm, useToast } from '../components/ui';

const KIND: Record<string, string> = { handwriting: 'כתב יד', display: 'כותרות', serif: 'סריף', sans: 'סנס' };

export default function Fonts() {
  const toast = useToast();
  const { brand } = useBrand();
  const { ask, node } = useConfirm();
  const fonts = useLiveQuery(() => db.fonts.toArray(), []) ?? [];
  const [sample, setSample] = useState('נועם · כ״ב בתשרי תשפ״ז');
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function addFiles(files: FileList | File[]) {
    let n = 0;
    for (const f of Array.from(files)) {
      if (!/\.(ttf|otf|woff2?|ttc)$/i.test(f.name)) { toast(`${f.name}: סוג קובץ לא נתמך`, 'bad'); continue; }
      const family = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
      const asset: FontAsset = { id: uid('ft'), family, blob: f, createdAt: Date.now() };
      await registerFont(asset);
      await db.fonts.put(asset);
      n++;
    }
    if (n) toast(n === 1 ? 'הפונט נוסף ומופיע בכל המסכים' : `${n} פונטים נוספו`);
  }

  async function setBrandFont(family?: string) {
    const kv = await getKV<Partial<Brand>>('brand', {});
    await setKV('brand', { ...kv, fontFamily: family });
    toast(family ? 'הפונט הוגדר לכל המערכת' : 'חזרה לפונט ברירת מחדל');
  }
  async function rename(f: FontAsset, family: string) {
    if (!family.trim()) return;
    await db.fonts.update(f.id, { family: family.trim() });
    toast('השם עודכן. הפונט ייטען מחדש אחרי רענון העמוד.');
  }
  async function remove(f: FontAsset) {
    if (!(await ask(`למחוק את הפונט "${f.family}"? עיצובים שנשמרו כבר לא יושפעו.`, 'מחיקה'))) return;
    await db.fonts.delete(f.id);
    if (brand.fontFamily === f.family) await setBrandFont(undefined);
  }

  return (
    <div>
      <div className="mb-5">
        <h1 className="h-display text-3xl font-semibold">פונטים</h1>
        <p className="mt-1 text-sm text-muted">ספריית הפונטים של הסטודיו. פונט שמעלים כאן זמין בעיצוב שמות, בכיתובי האלבום ובמראה של המערכת.</p>
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
        className={`card mb-6 flex flex-col items-center gap-3 border-2 border-dashed p-8 text-center transition ${drag ? 'border-accent bg-accent/5' : 'border-line'}`}>
        <Upload className="text-accent" />
        <div className="font-medium">גוררים לכאן קבצי פונט (TTF, OTF, WOFF) או</div>
        <button className="btn btn-primary" onClick={() => input.current?.click()}>בחירת קבצים</button>
        <input ref={input} type="file" multiple accept=".ttf,.otf,.woff,.woff2" className="hidden" onChange={(e) => e.target.files && addFiles(e.target.files)} />
        <p className="max-w-lg text-xs leading-5 text-muted">רוצה את פונט תל אביב? מעלים אותו כאן פעם אחת. הרישיון של הפונט הוא באחריותך, והקובץ נשאר רק בדפדפן שלך.</p>
      </div>

      <div className="mb-4 flex items-center gap-3">
        <label className="label !mb-0">טקסט לדוגמה</label>
        <input className="input max-w-sm" value={sample} onChange={(e) => setSample(e.target.value)} />
      </div>

      <h2 className="h-display mb-3 text-lg font-semibold">הפונטים שלי</h2>
      {fonts.length === 0 ? <Empty title="עוד לא הועלו פונטים" sub="הפונטים שתעלי יופיעו כאן עם תצוגה מקדימה." /> : (
        <div className="mb-8 grid grid-cols-1 gap-3 md:grid-cols-2">
          {fonts.map((f) => (
            <div key={f.id} className="card p-4">
              <div className="flex items-center gap-2">
                <input className="input !w-auto min-w-0 flex-1 !py-1.5 text-sm" defaultValue={f.family} onBlur={(e) => e.target.value !== f.family && rename(f, e.target.value)} />
                {brand.fontFamily === f.family ? <Chip tone="good"><Check size={12} /> פונט המערכת</Chip> : <button className="btn btn-outline btn-sm" onClick={() => setBrandFont(f.family)}>קביעה כפונט המערכת</button>}
                <button className="btn btn-ghost btn-sm !p-1.5" aria-label="מועדף" onClick={() => db.fonts.update(f.id, { fav: !f.fav })}><Star size={16} fill={f.fav ? 'currentColor' : 'none'} className={f.fav ? 'text-gold' : ''} /></button>
                <button className="btn btn-ghost btn-sm !p-1.5 !text-bad" aria-label="מחיקה" onClick={() => remove(f)}><Trash2 size={16} /></button>
              </div>
              <div className="mt-3 truncate text-3xl" style={{ fontFamily: `"${f.family}", Heebo, sans-serif` }}>{sample}</div>
            </div>
          ))}
        </div>
      )}

      <h2 className="h-display mb-3 text-lg font-semibold">פונטים מובנים</h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {BUILTIN_FONTS.map((f) => (
          <div key={f.family} className="card p-4">
            <div className="flex items-center gap-2">
              <div className="flex-1 text-sm font-medium">{f.label} <span className="text-xs text-muted" dir="ltr">· {f.family}</span></div>
              <Chip>{KIND[f.kind]}</Chip>
              {brand.fontFamily === f.family ? <Chip tone="good"><Check size={12} /> פונט המערכת</Chip> : <button className="btn btn-ghost btn-sm" onClick={() => setBrandFont(f.family)}>קביעה כפונט המערכת</button>}
            </div>
            <div className="mt-3 truncate text-3xl" style={{ fontFamily: `"${f.family}", sans-serif` }}>{sample}</div>
          </div>
        ))}
      </div>
      {brand.fontFamily && <button className="btn btn-ghost btn-sm mt-4" onClick={() => setBrandFont(undefined)}>חזרה לפונט ברירת המחדל של המערכת</button>}
      {node}
    </div>
  );
}
