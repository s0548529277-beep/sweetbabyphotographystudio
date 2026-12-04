import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hebDay } from '../lib/hebrew';
import { log, patchClient } from '../lib/ops';
import { useToast } from '../components/ui';
import type { BabyDetails, Client } from '../lib/types';
import { PortalFrame } from './PortalApp';

export default function Questionnaire({ client: c }: { client: Client }) {
  const nav = useNavigate();
  const toast = useToast();
  const [b, setB] = useState<BabyDetails>({ captionLang: 'he', ...c.baby });
  const set = (p: Partial<BabyDetails>) => setB((x) => ({ ...x, ...p }));
  const ok = !!b.nameHe?.trim();

  async function save() {
    await patchClient(c.id, (x) => ({ baby: b, questionnaireDoneAt: Date.now(), activity: log(x, 'מולא שאלון פרטים לאלבום', 'client') }));
    toast('נשמר, תודה!');
    nav('..', { relative: 'path' });
  }

  return (
    <PortalFrame title="פרטים לאלבום" back="">
      <p className="mb-4 text-sm leading-6 text-muted">הפרטים האלה יופיעו באלבום ובעיצוב השם. אפשר להשאיר ריק מה שלא רלוונטי.</p>
      <div className="space-y-4">
        <div>
          <label className="label">שם בעברית *</label>
          <input className="input" value={b.nameHe ?? ''} onChange={(e) => set({ nameHe: e.target.value })} placeholder="לדוגמה: אורי" />
        </div>
        <div>
          <label className="label">שם באנגלית (אם רוצים כיתוב באנגלית)</label>
          <input className="input ltr" dir="ltr" value={b.nameEn ?? ''} onChange={(e) => set({ nameEn: e.target.value })} placeholder="Uri" />
        </div>
        <div>
          <label className="label">בן או בת</label>
          <div className="flex gap-2">
            {([['boy', 'בן'], ['girl', 'בת']] as const).map(([k, l]) => (
              <button key={k} type="button" className={`btn flex-1 ${b.gender === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => set({ gender: k })}>{l}</button>
            ))}
          </div>
        </div>
        <div>
          <label className="label">תאריך לידה</label>
          <input type="date" className="input" value={b.gregorianBirth ?? ''} onChange={(e) => set({ gregorianBirth: e.target.value })} />
          {b.gregorianBirth && <div className="mt-1.5 text-sm text-accent">{hebDay(b.gregorianBirth)}</div>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">שעת לידה</label>
            <input type="time" className="input" value={b.birthTime ?? ''} onChange={(e) => set({ birthTime: e.target.value })} />
          </div>
          <div>
            <label className="label">משקל לידה (ק״ג)</label>
            <input className="input" inputMode="decimal" value={b.weightKg ?? ''} onChange={(e) => set({ weightKg: e.target.value })} placeholder="3.250" />
          </div>
        </div>
        <div>
          <label className="label">בית חולים</label>
          <input className="input" value={b.hospital ?? ''} onChange={(e) => set({ hospital: e.target.value })} />
        </div>
        <div>
          <label className="label">שפת הכיתובים באלבום</label>
          <div className="flex gap-2">
            {([['he', 'עברית'], ['en', 'אנגלית']] as const).map(([k, l]) => (
              <button key={k} type="button" className={`btn flex-1 ${b.captionLang === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => set({ captionLang: k })}>{l}</button>
            ))}
          </div>
        </div>
        <button className="btn btn-accent btn-lg w-full" disabled={!ok} onClick={save}>שמירה</button>
      </div>
    </PortalFrame>
  );
}
