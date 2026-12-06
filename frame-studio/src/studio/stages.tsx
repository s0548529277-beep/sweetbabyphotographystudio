import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Check, Copy, Download, Eye, FileSignature, Hourglass, Printer, Search, Send, Upload } from 'lucide-react';
import { db } from '../lib/db';
import { MICHAL_OUTDOOR_CONTRACT_ID } from '../lib/content';
import { useBrand } from '../brand';
import { Chip, Field, Progress, useToast } from '../components/ui';
import { buildVars, correctionStats, escHtml, fillVars, miniMarkdown, money, portalUrl, safeSignatureSrc } from '../lib/logic';
import { addDaysISO, checkDay, diffDays, hebDay, hebFull, niceHebrewDay, todayISO, fullGreg } from '../lib/hebrew';
import { ensureAlbum, goStage, log, patchClient } from '../lib/ops';
import { cullClient, cullSummary } from '../lib/culling';
import { ingestFiles, type IngestProgress } from '../lib/ingest';
import { copyText, prepareImage, thumbUrl } from '../lib/images';
import type { Client, Photo } from '../lib/types';
import { dropUrl } from '../lib/images';

export interface PanelProps {
  client: Client;
  photos: Photo[];
  compose: (templateId?: string) => void;
  preview: () => void;
}

function Next({ children, onClick, disabled, hint }: { children: ReactNode; onClick: () => void; disabled?: boolean; hint?: string }) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line/70 pt-4">
      <button className="btn btn-accent btn-lg" onClick={onClick} disabled={disabled}>{children}</button>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

// ---------- 1. חוזה ----------
export function ContractPanel({ client: c, compose, preview }: PanelProps) {
  const { brand, policy } = useBrand();
  const toast = useToast();
  const contracts = useLiveQuery(() => db.contracts.toArray(), []) ?? [];
  const tpl = contracts.find((t) => t.id === c.contract.templateId) ?? contracts[0];
  const vars = useMemo(() => buildVars({ client: c, brand, policy }), [c, brand, policy]);
  const text = c.contract.textSnapshot ?? (tpl ? fillVars(tpl.body, vars) : '');
  const signed = !!c.contract.signedAt;

  const printContract = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<html dir="rtl" lang="he"><head><meta charset="utf-8"><title>חוזה ${escHtml(c.name)}</title>
      <style>body{font-family:Arial,sans-serif;max-width:720px;margin:40px auto;line-height:1.8;color:#222}h1{font-size:24px}img{height:70px}.sig{margin-top:30px;border-top:1px solid #ccc;padding-top:14px;font-size:13px}</style></head><body>
      ${miniMarkdown(text)}
      ${signed ? `<div class="sig"><div>נחתם דיגיטלית על ידי <strong>${escHtml(c.contract.signerName ?? c.name)}</strong> בתאריך ${fullGreg(new Date(c.contract.signedAt!))} (${hebFull(new Date(c.contract.signedAt!))}) בשעה ${new Date(c.contract.signedAt!).toLocaleTimeString('he-IL')}</div>${safeSignatureSrc(c.contract.signature) ? `<img src="${safeSignatureSrc(c.contract.signature)}"/>` : ''}<div>${c.contract.agreedPublish ? 'הלקוחה אישרה פרסום תמונות.' : 'הלקוחה לא אישרה פרסום תמונות.'}</div></div>` : ''}
      <script>setTimeout(()=>window.print(),300)<\/script></body></html>`);
    w.document.close();
  };

  async function send() {
    await patchClient(c.id, (x) => ({ contract: { ...x.contract, templateId: tpl?.id ?? x.contract.templateId, sentAt: Date.now() }, activity: log(x, 'החוזה נשלח לחתימה') }));
    compose('m_contract');
  }
  async function markManual() {
    await patchClient(c.id, (x) => ({ contract: { ...x.contract, signedAt: Date.now(), signerName: x.name, textSnapshot: text }, activity: log(x, 'החוזה סומן כחתום (על נייר)') }));
    toast('החוזה סומן כחתום');
  }
  async function updatePkg(k: 'photosToSelect' | 'albumPages' | 'price' | 'deposit', v: number) {
    await patchClient(c.id, (x) => {
      const pkg = { ...x.pkg, [k]: v };
      const payments = x.payments.map((p) => (p.kind === 'deposit' && p.status === 'due' ? { ...p, amount: pkg.deposit } : p.kind === 'balance' && p.status === 'due' ? { ...p, amount: Math.max(0, pkg.price - pkg.deposit) } : p));
      return { pkg, payments };
    });
  }

  return (
    <div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-2">
          <Field label="תבנית חוזה">
            <select className="input" disabled={signed} value={tpl?.id} onChange={(e) => patchClient(c.id, (x) => ({ contract: { ...x.contract, templateId: e.target.value } }))}>
              {contracts.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="מחיר (₪)"><input className="input" type="number" disabled={signed} value={c.pkg.price} onChange={(e) => updatePkg('price', +e.target.value)} /></Field>
            <Field label="מקדמה (₪)"><input className="input" type="number" disabled={signed} value={c.pkg.deposit} onChange={(e) => updatePkg('deposit', +e.target.value)} /></Field>
            <Field label="תמונות לבחירה"><input className="input" type="number" disabled={signed} value={c.pkg.photosToSelect} onChange={(e) => updatePkg('photosToSelect', +e.target.value)} /></Field>
            <Field label="עמודים באלבום"><input className="input" type="number" disabled={signed} value={c.pkg.albumPages} onChange={(e) => updatePkg('albumPages', +e.target.value)} /></Field>
          </div>
          {tpl?.id === MICHAL_OUTDOOR_CONTRACT_ID && (
            <div className="rounded-2xl border border-line/70 p-3">
              <div className="mb-2 text-xs text-muted">פרטי המועד נכנסים לחוזה לבד. אפשר לתקן כאן:</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="תאריך"><input className="input" type="date" disabled={signed} value={c.shootDate ?? ''} onChange={(e) => patchClient(c.id, { shootDate: e.target.value || undefined })} /></Field>
                <Field label="שעה"><input className="input" type="time" disabled={signed} value={c.shootTime ?? ''} onChange={(e) => patchClient(c.id, { shootTime: e.target.value || undefined })} /></Field>
                <Field label="מקום"><input className="input" disabled={signed} value={c.location ?? ''} onChange={(e) => patchClient(c.id, { location: e.target.value || undefined })} placeholder="למשל: חוף פלמחים" /></Field>
                <Field label="משך הצילום"><input className="input" disabled={signed} value={c.duration ?? ''} onChange={(e) => patchClient(c.id, { duration: e.target.value || undefined })} placeholder="למשל: שעה וחצי" /></Field>
              </div>
            </div>
          )}
          {signed ? (
            <div className="rounded-2xl bg-good/10 p-4 text-sm">
              <div className="flex items-center gap-2 font-semibold text-good"><Check size={16} /> החוזה נחתם</div>
              <div className="mt-1 text-xs text-ink/70">{c.contract.signerName} · {hebFull(new Date(c.contract.signedAt!))} · {new Date(c.contract.signedAt!).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</div>
              {c.contract.signature && <img src={c.contract.signature} alt="חתימה" className="mt-2 h-14 rounded-lg bg-white p-1" />}
              <div className="mt-2 text-xs">{c.contract.agreedPublish ? '✓ אישרה פרסום תמונות' : 'לא אישרה פרסום תמונות'}</div>
              <button className="btn btn-outline btn-sm mt-3" onClick={printContract}><Printer size={14} /> הדפסה או שמירה כ-PDF</button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={send}><Send size={15} /> {c.contract.sentAt ? 'שליחה חוזרת' : 'שליחה לחתימה בטלפון'}</button>
              <button className="btn btn-outline" onClick={preview}><Eye size={15} /> תצוגת לקוחה</button>
              <button className="btn btn-ghost" onClick={markManual}><FileSignature size={15} /> נחתם על נייר</button>
            </div>
          )}
          {!signed && c.contract.sentAt && <p className="flex items-center gap-1.5 text-xs text-warn"><Hourglass size={13} /> נשלח, ממתין לחתימה</p>}
        </div>
        <div className="lg:col-span-3">
          <div className="scroll-thin max-h-[420px] overflow-y-auto rounded-2xl border border-line/70 bg-bg/50 p-5 text-sm leading-relaxed [&_h1]:mb-3 [&_h1]:text-lg [&_h1]:font-semibold [&_p]:mb-3" dangerouslySetInnerHTML={{ __html: miniMarkdown(text) }} />
          <p className="mt-2 text-xs text-muted">{tpl?.id === MICHAL_OUTDOOR_CONTRACT_ID ? 'זה החוזה שלך לצילומי חוץ, והוא מתמלא אוטומטית מפרטי הלקוחה. הוא נשמר כצילום מצב ברגע החתימה. את הנוסח אפשר לערוך בהגדרות.' : 'זו תבנית לדוגמה. כדאי שעורך דין יעבור עליה לפני שימוש אמיתי, והיא נשמרת כצילום מצב ברגע החתימה.'}</p>
        </div>
      </div>
      <Next onClick={() => goStage(c.id, 2, 'עברנו לתכנון הצילום')} disabled={!signed} hint={signed ? undefined : 'אפשר להמשיך אחרי שהחוזה נחתם'}>לשלב הבא: תכנון צילום ←</Next>
    </div>
  );
}

// ---------- 2. תכנון ----------
export function PlanPanel({ client: c, compose }: PanelProps) {
  const { brand } = useBrand();
  const chk = useMemo(() => c.shootDate ? checkDay(c.shootDate, c.shootTime, brand.lat, brand.lon, brand.tz) : null, [c.shootDate, c.shootTime, brand]);
  const set = (p: Partial<Client>) => patchClient(c.id, p);
  const setBaby = (p: Partial<Client['baby']>) => patchClient(c.id, (x) => ({ baby: { ...x.baby, ...p } }));
  const showBaby = ['newborn', 'halaka', 'smash'].includes(c.type);
  return (
    <div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label="תאריך הצילום"><input className="input" type="date" value={c.shootDate ?? ''} onChange={(e) => set({ shootDate: e.target.value })} /></Field>
            <Field label="שעה"><input className="input" type="time" value={c.shootTime ?? ''} onChange={(e) => set({ shootTime: e.target.value })} /></Field>
          </div>
          <Field label="מקום"><input className="input" value={c.location ?? ''} onChange={(e) => set({ location: e.target.value })} placeholder="בית הלקוחות / הסטודיו / שם המקום" /></Field>
          {c.shootDate && (
            <div className={`rounded-2xl p-3.5 text-sm ${chk?.conflict ? 'bg-bad/10 text-bad' : 'bg-good/10 text-good'}`}>
              <div className="flex items-center gap-2 font-semibold">{chk?.conflict ? <AlertTriangle size={16} /> : <Check size={16} />}{niceHebrewDay(c.shootDate)}</div>
              <div className="mt-1 text-xs">{chk?.conflict ? `שימי לב: ${chk.conflict}. כדאי להזיז את המועד.` : 'אין התנגשות עם שבת או חג.'}</div>
              <div className="mt-1 text-xs opacity-80">{[chk?.candleLighting && `הדלקת נרות ${chk.candleLighting}`, chk?.havdalah && `יציאת שבת ${chk.havdalah}`, chk?.sunset && `שקיעה ${chk.sunset}`].filter(Boolean).join(' · ')}</div>
            </div>
          )}
          <div className="rounded-2xl bg-bg p-3.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">שאלון פרטים ללקוחה</span>
              {c.questionnaireDoneAt ? <Chip tone="good">מולא</Chip> : <Chip tone="warn">ממתין</Chip>}
            </div>
            <p className="mt-1 text-xs text-muted">הלקוחה ממלאת בטלפון את שם התינוק, תאריך הלידה, שעה, משקל ובית חולים. הפרטים נכנסים לאלבום לבד.</p>
            <button className="btn btn-outline btn-sm mt-2" onClick={() => compose('m_questionnaire')}><Send size={14} /> שליחת השאלון</button>
          </div>
        </div>
        {showBaby ? (
          <div className="rounded-2xl border border-line/70 p-4">
            <h4 className="h-display mb-3 text-sm font-semibold">פרטי התינוק לאלבום</h4>
            <div className="grid grid-cols-2 gap-2">
              <Field label="שם בעברית"><input className="input" value={c.baby.nameHe ?? ''} onChange={(e) => setBaby({ nameHe: e.target.value })} /></Field>
              <Field label="שם באנגלית"><input className="input" dir="ltr" value={c.baby.nameEn ?? ''} onChange={(e) => setBaby({ nameEn: e.target.value })} /></Field>
              <Field label="בן או בת">
                <select className="input" value={c.baby.gender ?? ''} onChange={(e) => setBaby({ gender: (e.target.value || undefined) as 'boy' | 'girl' })}><option value="">—</option><option value="boy">בן</option><option value="girl">בת</option></select>
              </Field>
              <Field label="שפת הכיתובים">
                <select className="input" value={c.baby.captionLang ?? 'he'} onChange={(e) => setBaby({ captionLang: e.target.value as 'he' | 'en' })}><option value="he">עברית</option><option value="en">English</option></select>
              </Field>
              <Field label="תאריך לידה (לועזי)"><input className="input" type="date" value={c.baby.gregorianBirth ?? ''} onChange={(e) => setBaby({ gregorianBirth: e.target.value })} /></Field>
              <Field label="שעת לידה"><input className="input" type="time" value={c.baby.birthTime ?? ''} onChange={(e) => setBaby({ birthTime: e.target.value })} /></Field>
              <Field label="משקל (ק״ג)"><input className="input" inputMode="decimal" value={c.baby.weightKg ?? ''} onChange={(e) => setBaby({ weightKg: e.target.value })} /></Field>
              <Field label="בית חולים"><input className="input" value={c.baby.hospital ?? ''} onChange={(e) => setBaby({ hospital: e.target.value })} /></Field>
            </div>
            {c.baby.gregorianBirth && <div className="mt-3 rounded-xl bg-accent/10 px-3 py-2 text-sm text-brand">תאריך עברי: <strong>{hebFull(c.baby.gregorianBirth)}</strong></div>}
            <Link to={`/names?client=${c.id}`} className="btn btn-soft btn-sm mt-3">לסטודיו השמות של {c.baby.nameHe ?? 'התינוק'} ←</Link>
          </div>
        ) : <div className="grid place-items-center rounded-2xl border border-dashed border-line p-6 text-sm text-muted">אין צורך בפרטי תינוק בצילום מסוג זה.</div>}
      </div>
      <Next onClick={() => goStage(c.id, 3, 'הצילום בוצע')} disabled={!c.shootDate} hint={c.shootDate ? 'אחרי הצילום, ממשיכים להעלאת התמונות' : 'כדאי לקבוע תאריך קודם'}>הצילום בוצע ←</Next>
    </div>
  );
}

// ---------- 3. העלאה ----------
export function UploadPanel({ client: c, photos }: PanelProps) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [prog, setProg] = useState<IngestProgress | null>(null);
  const [drag, setDrag] = useState(false);
  const busy = !!prog && prog.done < prog.total;

  async function take(list: FileList | File[]) {
    const files = [...list].filter((f) => f.type.startsWith('image/'));
    if (!files.length) { toast('לא נמצאו קבצי תמונה (JPG או PNG)', 'bad'); return; }
    setProg({ done: 0, total: files.length });
    await ingestFiles(c.id, files.map((f) => ({ file: f, name: f.name })), setProg);
    await cullClient(c.id);
    await patchClient(c.id, (x) => ({ activity: log(x, `הועלו ${files.length} תמונות`) }));
    toast(`${files.length} תמונות נקלטו והסינון האוטומטי רץ`);
    setProg(null);
  }

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files); }}
        className={`grid place-items-center rounded-3xl border-2 border-dashed px-6 py-12 text-center transition ${drag ? 'border-accent bg-accent/10' : 'border-line bg-bg/60'}`}>
        <Upload size={30} className="text-accent" />
        <div className="h-display mt-3 text-lg font-semibold">גוררים לכאן את כל התמונות מהצילום</div>
        <p className="mt-1 max-w-md text-sm text-muted">התמונות נשארות במחשב שלך ולא עולות לאף שרת. הן מוקטנות לתצוגה, נבדקות לחדות, ומקובצות לפי דמיון.</p>
        <div className="mt-4 flex gap-2">
          <button className="btn btn-primary" disabled={busy} onClick={() => input.current?.click()}>בחירת קבצים</button>
        </div>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && take(e.target.files)} />
      </div>
      {prog && (
        <div className="mt-4 rounded-2xl bg-bg p-4">
          <div className="mb-2 flex justify-between text-sm"><span>{busy ? `קולטת: ${prog.current ?? ''}` : 'סיימנו'}</span><span>{prog.done} / {prog.total}</span></div>
          <Progress value={prog.done} max={prog.total} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <Chip tone={photos.length ? 'good' : 'muted'}>{photos.length} תמונות בגלריה</Chip>
        {photos.length > 0 && <span className="text-xs text-muted">אפשר להוסיף עוד בכל רגע.</span>}
      </div>
      <Next onClick={async () => { await cullClient(c.id); await goStage(c.id, 4, 'עברנו לסינון'); }} disabled={!photos.length || busy}>לסינון התמונות ←</Next>
    </div>
  );
}

// ---------- 4. סינון ----------
export function CullPanel({ client: c, photos }: PanelProps) {
  const toast = useToast();
  const nav = useNavigate();
  const sum = cullSummary(photos);
  async function prepare() {
    await db.transaction('rw', db.photos, async () => {
      for (const p of photos) await db.photos.update(p.id, { inSelection: p.cull !== 'reject' });
    });
    await goStage(c.id, 5, `נבחרו ${photos.filter((p) => p.cull !== 'reject').length} תמונות לגלריה של הלקוחה`);
  }
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Count n={sum.keep} label="נשארות" tone="good" />
        <Count n={sum.maybe} label="לבדיקה" tone="warn" />
        <Count n={sum.reject} label="יוצאות (טשטוש או כפולות)" tone="bad" />
        <Count n={photos.length} label="סה״כ" />
      </div>
      <p className="mt-4 max-w-2xl text-sm text-ink/80">המערכת מציעה, ואת מחליטה: אף תמונה לא נמחקת. מטושטשות וכפולות מסומנות לצאת, ובכל רצף דומה נשארת התמונה החדה ביותר. אפשר לשנות כל החלטה, במקלדת או בלחיצה.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={`/clients/${c.id}/cull`} className="btn btn-primary btn-lg"><Search size={16} /> פתיחת מרחב הסינון</Link>
        <button className="btn btn-outline" onClick={async () => { await cullClient(c.id, undefined, true); toast('הסינון האוטומטי רץ מחדש'); }}>הרצה מחדש של ההמלצות</button>
      </div>
      <Next onClick={prepare} disabled={!photos.length}>הכנת הגלריה לבחירה ←</Next>
      <button className="hidden" onClick={() => nav('/')} />
    </div>
  );
}
function Count({ n, label, tone }: { n: number; label: string; tone?: 'good' | 'warn' | 'bad' }) {
  const c = tone === 'good' ? 'text-good' : tone === 'warn' ? 'text-warn' : tone === 'bad' ? 'text-bad' : '';
  return <div className="rounded-2xl bg-bg p-4 text-center"><div className={`h-display text-3xl font-semibold ${c}`}>{n}</div><div className="mt-0.5 text-xs text-muted">{label}</div></div>;
}

// ---------- 5. שליחה ----------
export function SendPanel({ client: c, photos, compose, preview }: PanelProps) {
  const toast = useToast();
  const pool = photos.filter((p) => p.inSelection).length;
  const [deadline, setDeadline] = useState(c.selectionDeadline ?? addDaysISO(todayISO(), 14));
  const link = portalUrl(c.code);
  async function send() {
    await patchClient(c.id, (x) => ({ stage: 6, selectionSentAt: Date.now(), selectionDeadline: deadline, activity: log(x, 'הגלריה נשלחה לבחירה') }));
    compose('m_selection');
  }
  return (
    <div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3"><Count n={pool} label="תמונות בגלריה" /><Count n={c.pkg.photosToSelect} label="נכללות בחבילה" /></div>
          <Field label="מועד אחרון לבחירה" hint={`${niceHebrewDay(deadline)} · ${diffDays(deadline, todayISO())} ימים מהיום`}>
            <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
        </div>
        <div className="rounded-2xl bg-bg p-4 text-sm">
          <div className="font-semibold">הקישור האישי של {c.name}</div>
          <div className="mt-2 break-all rounded-xl bg-surface p-3 text-xs" dir="ltr">{link}</div>
          <div className="mt-2 flex items-center gap-2"><span className="text-xs text-muted">קוד אישי</span><Chip tone="brand" className="!text-sm tracking-widest">{c.code}</Chip></div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn btn-outline btn-sm" onClick={async () => { toast((await copyText(link)) ? 'הקישור הועתק' : 'ההעתקה נחסמה בדפדפן, אפשר לסמן ולהעתיק ידנית'); }}><Copy size={14} /> העתקת קישור</button>
            <button className="btn btn-outline btn-sm" onClick={preview}><Eye size={14} /> תצוגת לקוחה</button>
          </div>
          <p className="mt-3 text-xs text-muted">הלקוחה נכנסת מהקישור בלי אפליקציה ובלי סיסמה. הקוד האישי מגן על הגלריה.</p>
        </div>
      </div>
      <Next onClick={send} disabled={!pool}>שליחת הגלריה ללקוחה <Send size={16} /></Next>
    </div>
  );
}

// ---------- 6. בחירה ----------
export function SelectPanel({ client: c, photos, compose, preview }: PanelProps) {
  const hearts = photos.filter((p) => p.heart);
  const noted = photos.filter((p) => p.note);
  const quota = c.pkg.photosToSelect;
  const left = c.selectionDeadline ? diffDays(c.selectionDeadline, todayISO()) : null;
  const done = !!c.selectionDoneAt;
  return (
    <div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl bg-bg p-4 lg:col-span-2">
          <div className="flex items-baseline justify-between"><span className="h-display text-3xl font-semibold">{hearts.length}<span className="text-base font-normal text-muted"> מתוך {quota}</span></span>{done ? <Chip tone="good">הלקוחה סיימה</Chip> : <Chip tone="warn">בבחירה</Chip>}</div>
          <div className="mt-3"><Progress value={hearts.length} max={quota} tone={hearts.length > quota ? 'warn' : 'brand'} /></div>
          {hearts.length > quota && <p className="mt-2 text-xs text-warn">נבחרו {hearts.length - quota} תמונות מעבר לחבילה: {money((hearts.length - quota) * c.pkg.extraPhotoPrice)} לתוספת.</p>}
          {left !== null && !done && <p className={`mt-2 flex items-center gap-1.5 text-sm ${left < 0 ? 'text-bad' : 'text-ink/70'}`}><Hourglass size={14} /> {left < 0 ? `המועד עבר לפני ${-left} ימים` : left === 0 ? 'המועד האחרון היום' : `נשארו ${left} ימים · ${niceHebrewDay(c.selectionDeadline!)}`}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn btn-outline" onClick={() => compose('m_selection_nudge')}><Send size={15} /> תזכורת ללקוחה</button>
            <button className="btn btn-outline" onClick={preview}><Eye size={15} /> תצוגת לקוחה</button>
            {!done && <button className="btn btn-ghost" onClick={() => patchClient(c.id, (x) => ({ selectionDoneAt: Date.now(), activity: log(x, 'הבחירה סומנה כהושלמה ידנית') }))}>סימון כהושלם ידנית</button>}
          </div>
        </div>
        <div className="rounded-2xl border border-line/70 p-4">
          <h4 className="h-display mb-2 text-sm font-semibold">הערות הלקוחה על תמונות ({noted.length})</h4>
          {noted.length === 0 ? <p className="text-xs text-muted">אין עדיין הערות.</p> : (
            <ul className="space-y-2">{noted.slice(0, 5).map((p) => (
              <li key={p.id} className="flex gap-2 text-xs"><img src={thumbUrl(p)} className="h-12 w-12 shrink-0 rounded-lg object-cover" /><span className="leading-snug">{p.note}</span></li>
            ))}</ul>
          )}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-6 gap-1.5 sm:grid-cols-10">
        {hearts.slice(0, 20).map((p) => <img key={p.id} src={thumbUrl(p)} className="aspect-square w-full rounded-lg object-cover" />)}
      </div>
      <Next onClick={() => goStage(c.id, 7, 'עברנו לעריכה', { selectionDoneAt: c.selectionDoneAt ?? Date.now() })} disabled={hearts.length === 0} hint={done ? undefined : 'אפשר להמשיך גם לפני שהלקוחה סיימה'}>מעבר לעריכה ←</Next>
    </div>
  );
}

// ---------- 7. עריכה ----------
export function EditPanel({ client: c, photos }: PanelProps) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const picked = photos.filter((p) => p.heart || (!photos.some((x) => x.heart) && p.inSelection));
  const editedCount = picked.filter((p) => p.edited).length;
  const stem = (n: string) => n.replace(/\.[^.]+$/, '').toLowerCase().replace(/[-_ ]?(edit|edited|ערוך|final)$/i, '');

  async function takeEdited(files: FileList) {
    setBusy(true);
    let hit = 0;
    for (const f of [...files]) {
      const target = picked.find((p) => stem(p.name) === stem(f.name));
      if (!target) continue;
      const prep = await prepareImage(f);
      dropUrl(target.id);
      await db.photos.update(target.id, { thumb: prep.thumb, preview: prep.preview, original: f, editedBlob: f, edited: true, w: prep.w, h: prep.h });
      hit++;
    }
    setBusy(false);
    toast(hit ? `${hit} תמונות ערוכות נקלטו במקום המקור` : 'לא נמצאו קבצים עם שמות תואמים לנבחרות', hit ? 'ok' : 'bad');
  }
  async function toAlbum() {
    await ensureAlbum(c);
    await goStage(c.id, 8, 'עברנו לעיצוב האלבום', { editDoneAt: Date.now(), albumDueDate: c.albumDueDate ?? addDaysISO(todayISO(), 14) });
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Chip tone="brand">{picked.length} תמונות נבחרו</Chip><Chip tone={editedCount === picked.length ? 'good' : 'warn'}>{editedCount} ערוכות</Chip>
        <div className="mr-auto flex gap-2">
          <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => input.current?.click()}><Upload size={14} /> העלאת קבצים ערוכים</button>
          <button className="btn btn-outline btn-sm" onClick={async () => { for (const p of picked) await db.photos.update(p.id, { edited: true }); toast('כל הנבחרות סומנו כערוכות'); }}><Check size={14} /> סימון הכול כערוך</button>
          <input ref={input} type="file" multiple accept="image/*" hidden onChange={(e) => e.target.files && takeEdited(e.target.files)} />
        </div>
      </div>
      <p className="mt-2 text-xs text-muted">עורכות ב-Evoto או בפוטושופ, ושומרות באותו שם קובץ. כשמעלים את הערוכות, הן מחליפות את המקור אוטומטית לפי השם.</p>
      <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
        {picked.map((p) => (
          <button key={p.id} onClick={() => db.photos.update(p.id, { edited: !p.edited })} className="group relative overflow-hidden rounded-xl" title={p.name}>
            <img src={thumbUrl(p)} className="aspect-square w-full object-cover" />
            <span className={`absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full text-white ${p.edited ? 'bg-good' : 'bg-ink/40'}`}><Check size={12} /></span>
            <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-ink/70 to-transparent px-1.5 pb-1 pt-4 text-[10px] text-white" dir="ltr">{p.name}</span>
          </button>
        ))}
      </div>
      <Next onClick={toAlbum} disabled={!picked.length}>לעיצוב האלבום ←</Next>
    </div>
  );
}

// ---------- 8. אלבום ----------
export function AlbumPanel({ client: c, compose }: PanelProps) {
  const album = useLiveQuery(() => db.albums.where('clientId').equals(c.id).first(), [c.id]);
  const nav = useNavigate();
  const v = album?.versions[album.versions.length - 1];
  async function send() {
    if (!album || !v) return;
    await db.albums.put({ ...album, versions: album.versions.map((x) => (x.n === v.n ? { ...x, status: 'sent', sentAt: Date.now() } : x)) });
    await patchClient(c.id, (x) => ({ stage: 9, albumSentAt: Date.now(), activity: log(x, `גרסה ${v.n} של האלבום נשלחה לאישור`) }));
    compose('m_album');
  }
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Count n={v?.spreads.length ?? 0} label="כפולות" />
        <Count n={v?.n ?? 0} label="גרסה" />
        <div className="rounded-2xl bg-bg p-4 text-center"><div className="h-display text-xl font-semibold">{album ? album.sizeKey.replace('x', '×') : '—'}</div><div className="mt-1 text-xs text-muted">גודל אלבום (ס״מ)</div></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-primary btn-lg" onClick={() => nav(`/albums/${c.id}`)}>פתיחת סטודיו האלבומים</button>
        <button className="btn btn-outline" onClick={async () => { await ensureAlbum(c); nav(`/albums/${c.id}`); }}>בניית אלבום אוטומטית</button>
      </div>
      <Next onClick={send} disabled={!album || !v?.spreads.length} hint="האלבום נשלח כקישור לאישור בטלפון, עם הסבר ומונה תיקונים">שליחה ללקוחה לאישור <Send size={16} /></Next>
    </div>
  );
}

// ---------- 9. אישור ----------
export function ApprovePanel({ client: c, compose }: PanelProps) {
  const { policy } = useBrand();
  const toast = useToast();
  const nav = useNavigate();
  const album = useLiveQuery(() => db.albums.where('clientId').equals(c.id).first(), [c.id]);
  const st = correctionStats(c, policy);
  const approved = !!c.albumApprovedAt;
  const open = c.corrections.filter((x) => x.status === 'open');
  async function newVersion() {
    if (!album) return;
    const last = album.versions[album.versions.length - 1];
    const next = { n: last.n + 1, createdAt: Date.now(), status: 'draft' as const, spreads: structuredClone(last.spreads).map((s) => ({ ...s, note: undefined })) };
    await db.albums.put({ ...album, versions: [...album.versions, next], updatedAt: Date.now() });
    nav(`/albums/${c.id}`);
  }
  async function resolveAll() {
    await patchClient(c.id, (x) => ({ corrections: x.corrections.map((k) => (k.status === 'open' ? { ...k, status: 'done', doneAt: Date.now() } : k)), activity: log(x, 'כל התיקונים סומנו כבוצעו') }));
    toast('התיקונים סומנו כבוצעו');
  }
  async function finish() {
    await patchClient(c.id, (x) => ({ done: true, activity: log(x, 'התיק הושלם') }));
    toast('התיק הושלם');
  }
  return (
    <div>
      {approved ? (
        <div className="rounded-2xl bg-good/10 p-4">
          <div className="flex items-center gap-2 font-semibold text-good"><Check size={18} /> הלקוחה אישרה את האלבום להדפסה</div>
          <div className="mt-1 text-sm text-ink/80">{niceHebrewDay(new Date(c.albumApprovedAt!))} · {new Date(c.albumApprovedAt!).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} · גרסה {album?.versions[album.versions.length - 1]?.n}</div>
          <p className="mt-1 text-xs text-muted">האישור נשמר כהוכחה עם תאריך ושעה.</p>
        </div>
      ) : (
        <div className="rounded-2xl bg-bg p-4 text-sm">
          <div className="flex items-center gap-2 font-semibold"><Hourglass size={16} className="text-warn" /> ממתין לאישור הלקוחה</div>
          <div className="mt-1 text-xs text-muted">נשלח {c.albumSentAt ? hebDay(new Date(c.albumSentAt)) : ''} · {c.pkg.albumApprovalDays} ימים לאישור</div>
        </div>
      )}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Count n={st.freeLeft} label="תיקונים ללא עלות נשארו" tone={st.freeLeft ? 'good' : 'warn'} />
        <Count n={open.length} label="תיקונים פתוחים" tone={open.length ? 'bad' : undefined} />
        <div className="rounded-2xl bg-bg p-4 text-center"><div className="h-display text-3xl font-semibold">{money(st.chargeableTotal)}</div><div className="mt-0.5 text-xs text-muted">בתשלום על תיקונים</div></div>
      </div>
      {c.corrections.length > 0 && (
        <ul className="mt-4 space-y-2">
          {c.corrections.map((k) => (
            <li key={k.id} className="flex items-center gap-3 rounded-xl border border-line/70 px-3.5 py-2.5 text-sm">
              <Chip tone={k.status === 'open' ? 'bad' : 'good'}>{k.status === 'open' ? 'פתוח' : 'בוצע'}</Chip>
              <span className="flex-1">{k.text}</span>
              <span className="text-xs text-muted">גרסה {k.albumVersion}</span>
              {k.chargeable && <Chip tone="warn">{money(k.price)}</Chip>}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {!approved && <button className="btn btn-primary" onClick={newVersion}>גרסה חדשה לתיקונים</button>}
        {open.length > 0 && <button className="btn btn-outline" onClick={resolveAll}><Check size={15} /> סימון הכול כבוצע</button>}
        {!approved && <button className="btn btn-outline" onClick={() => compose('m_album_v2')}><Send size={15} /> שליחת גרסה מתוקנת</button>}
        {!approved && c.albumSentAt && <button className="btn btn-ghost" onClick={() => compose('m_album')}>תזכורת אישור</button>}
        {approved && <button className="btn btn-outline" onClick={() => nav(`/albums/${c.id}`)}><Download size={15} /> קבצים מוכנים לדפוס</button>}
        {approved && <button className="btn btn-outline" onClick={() => compose('m_review')}>בקשת המלצה</button>}
      </div>
      {approved && <Next onClick={finish} disabled={c.done}>{c.done ? 'התיק הושלם' : 'סיום התיק ✓'}</Next>}
    </div>
  );
}
