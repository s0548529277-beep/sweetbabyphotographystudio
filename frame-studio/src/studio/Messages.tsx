import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Copy, MessageCircle, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { DEFAULT_MESSAGES } from '../lib/content';
import { buildVars, fillVars, waLink } from '../lib/logic';
import { copyText, uid } from '../lib/images';
import { STAGES, type MessageTemplate } from '../lib/types';
import { Chip, Empty, Field, useConfirm, useToast } from '../components/ui';

const CHANNEL = { whatsapp: 'וואטסאפ', email: 'מייל', both: 'וואטסאפ ומייל' } as const;

export default function Messages() {
  const toast = useToast();
  const { brand, policy } = useBrand();
  const { ask, node } = useConfirm();
  const list = useLiveQuery(() => db.messages.toArray(), []) ?? [];
  const clients = useLiveQuery(() => db.clients.filter((c) => !c.lead).toArray(), []) ?? [];
  const [sel, setSel] = useState<string>('');
  const [draft, setDraft] = useState<MessageTemplate | null>(null);
  const [sampleId, setSampleId] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (!sel && list.length) setSel(list.find((m) => m.stage === 1)?.id ?? list[0].id); }, [list, sel]);
  useEffect(() => { const t = list.find((m) => m.id === sel); setDraft(t ? { ...t } : null); }, [sel, list]);
  useEffect(() => { if (!sampleId && clients.length) setSampleId(clients[0].id); }, [clients, sampleId]);

  const sample = clients.find((c) => c.id === sampleId);
  const vars = useMemo(() => (sample ? buildVars({ client: sample, brand, policy }) : {}), [sample, brand, policy]);
  const preview = draft ? fillVars(draft.body, vars) : '';
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(list.find((m) => m.id === sel));
  const isDefault = DEFAULT_MESSAGES.some((m) => m.id === sel);

  const groups = useMemo(() => {
    const g = new Map<number, MessageTemplate[]>();
    [...list].sort((a, b) => (a.stage || 99) - (b.stage || 99)).forEach((m) => g.set(m.stage, [...(g.get(m.stage) ?? []), m]));
    return [...g.entries()];
  }, [list]);

  function insert(v: string) {
    if (!draft) return;
    const el = area.current;
    const tag = `{{${v}}}`;
    if (!el) { setDraft({ ...draft, body: draft.body + tag }); return; }
    const s = el.selectionStart, e = el.selectionEnd;
    setDraft({ ...draft, body: draft.body.slice(0, s) + tag + draft.body.slice(e) });
    setTimeout(() => { el.focus(); el.setSelectionRange(s + tag.length, s + tag.length); }, 0);
  }
  async function save() { if (draft) { await db.messages.put(draft); toast('התבנית נשמרה'); } }
  async function add() {
    const m: MessageTemplate = { id: uid('m'), name: 'תבנית חדשה', stage: 0, channel: 'whatsapp', body: 'היי {{שם}}, ' };
    await db.messages.put(m); setSel(m.id);
  }
  async function dup() { if (!draft) return; const m = { ...draft, id: uid('m'), name: `${draft.name} (עותק)` }; await db.messages.put(m); setSel(m.id); }
  async function remove() { if (draft && (await ask(`למחוק את "${draft.name}"?`, 'מחיקה'))) { await db.messages.delete(draft.id); setSel(''); } }
  async function reset() {
    const d = DEFAULT_MESSAGES.find((m) => m.id === sel);
    if (d && (await ask('להחזיר את התבנית לנוסח המקורי? השינויים שלך יימחקו.', 'איפוס'))) { await db.messages.put(d); toast('הוחזר לנוסח המקורי'); }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-3xl font-semibold">מה כותבים</h1>
          <p className="mt-1 text-sm text-muted">הנוסחים לכל שלב: חוזה, בחירה, שליחת אלבום, תיקונים ועוד. כל הודעה מתמלאת לבד בשם, בתאריכים ובקישור.</p>
        </div>
        <button className="btn btn-primary" onClick={add}><Plus size={16} /> תבנית חדשה</button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="card scroll-thin max-h-[75vh] space-y-4 overflow-y-auto p-4">
          {groups.map(([stage, ms]) => (
            <div key={stage}>
              <div className="mb-1.5 text-xs font-semibold text-muted">{stage ? `שלב ${stage}: ${STAGES[stage - 1].label}` : 'כללי'}</div>
              <div className="space-y-1">
                {ms.map((m) => (
                  <button key={m.id} onClick={() => setSel(m.id)} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-sm ${sel === m.id ? 'bg-brand text-brand-ink' : 'hover:bg-ink/5'}`}>
                    <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {!draft ? <Empty icon={<MessageCircle />} title="בוחרים תבנית מהרשימה" /> : (
          <div className="space-y-4">
            <div className="card space-y-3.5 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="שם התבנית" className="sm:col-span-3"><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
                <Field label="שלב">
                  <select className="input" value={draft.stage} onChange={(e) => setDraft({ ...draft, stage: Number(e.target.value) })}>
                    <option value={0}>כללי</option>
                    {STAGES.map((s) => <option key={s.no} value={s.no}>{s.no}. {s.label}</option>)}
                  </select>
                </Field>
                <Field label="ערוץ">
                  <select className="input" value={draft.channel} onChange={(e) => setDraft({ ...draft, channel: e.target.value as MessageTemplate['channel'] })}>
                    {Object.entries(CHANNEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </Field>
                {draft.channel !== 'whatsapp' && <Field label="נושא המייל"><input className="input" value={draft.subject ?? ''} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></Field>}
              </div>
              <Field label="הטקסט">
                <textarea ref={area} className="input min-h-[220px] leading-7" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
              </Field>
              <div>
                <div className="label">להוספת פרט אוטומטי (לחיצה מוסיפה בנקודת הסמן)</div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(vars).map((k) => <button key={k} onClick={() => insert(k)} className="chip bg-accent/12 hover:bg-accent/25">{k}</button>)}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-line/70 pt-3">
                <button className="btn btn-primary" onClick={save} disabled={!dirty}><Save size={16} /> שמירה</button>
                <button className="btn btn-outline" onClick={dup}><Copy size={15} /> שכפול</button>
                {isDefault && <button className="btn btn-ghost" onClick={reset}><RotateCcw size={15} /> נוסח מקורי</button>}
                <button className="btn btn-ghost !text-bad" onClick={remove}><Trash2 size={15} /> מחיקה</button>
                {dirty && <Chip tone="warn">יש שינויים שלא נשמרו</Chip>}
              </div>
            </div>

            <div className="card p-5">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="h-display font-semibold">איך זה נראה אצל</h3>
                <select className="input !w-auto !py-1.5" value={sampleId} onChange={(e) => setSampleId(e.target.value)}>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              </div>
              <div className="whitespace-pre-wrap rounded-2xl bg-[#E7F2DD] p-4 text-[15px] leading-7">{preview}</div>
              <div className="mt-3 flex gap-2">
                <button className="btn btn-outline btn-sm" onClick={async () => { toast((await copyText(preview)) ? 'הועתק' : 'ההעתקה נחסמה בדפדפן'); }}><Copy size={14} /> העתקה</button>
                {sample && <a className="btn btn-outline btn-sm" target="_blank" rel="noreferrer" href={waLink(sample.phone, preview)}><MessageCircle size={14} /> וואטסאפ</a>}
              </div>
            </div>
          </div>
        )}
      </div>
      {node}
    </div>
  );
}
