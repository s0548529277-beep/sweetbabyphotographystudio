import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Printer } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { buildVars, escHtml, fillVars, miniMarkdown, money, safeSignatureSrc } from '../lib/logic';
import { fullGreg, hebFull } from '../lib/hebrew';
import { log, patchClient } from '../lib/ops';
import type { Client } from '../lib/types';
import { PortalFrame } from './PortalApp';
import SignaturePad from './SignaturePad';

export default function ContractSign({ client: c }: { client: Client }) {
  const { brand, policy } = useBrand();
  const nav = useNavigate();
  const tpl = useLiveQuery(() => db.contracts.get(c.contract.templateId), [c.contract.templateId]);
  const vars = useMemo(() => buildVars({ client: c, brand, policy }), [c, brand, policy]);
  const text = c.contract.textSnapshot ?? (tpl ? fillVars(tpl.body, vars) : '');
  const signed = !!c.contract.signedAt;

  const [read, setRead] = useState(false);
  const [publish, setPublish] = useState(false);
  const [name, setName] = useState(c.name);
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(false);

  const deposit = c.payments.find((p) => p.kind === 'deposit' && p.status === 'due');
  const ready = read && name.trim().length > 1 && !!sig && !busy;

  async function submit() {
    if (!ready) return;
    setBusy(true);
    await patchClient(c.id, (x) => ({
      contract: {
        ...x.contract,
        signedAt: Date.now(),
        signerName: name.trim(),
        signature: sig ?? undefined,
        textSnapshot: text,
        agreedPublish: publish,
        userAgent: navigator.userAgent,
      },
      stage: x.stage < 2 ? 2 : x.stage,
      activity: log(x, `החוזה נחתם בטלפון על ידי ${name.trim()}${publish ? ' (אישרה פרסום)' : ''}`, 'client'),
    }));
    setBusy(false);
    setThanks(true);
  }

  const printIt = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    const at = new Date(c.contract.signedAt ?? Date.now());
    w.document.write(`<html dir="rtl" lang="he"><head><meta charset="utf-8"><title>חוזה ${escHtml(c.name)}</title><style>body{font-family:Arial,sans-serif;max-width:720px;margin:40px auto;line-height:1.8;color:#222}img{height:70px}.sig{margin-top:30px;border-top:1px solid #ccc;padding-top:14px;font-size:13px}</style></head><body>${miniMarkdown(text)}<div class="sig">נחתם דיגיטלית על ידי <strong>${escHtml(c.contract.signerName)}</strong> בתאריך ${fullGreg(at)} (${hebFull(at)})<br/>${safeSignatureSrc(c.contract.signature) ? `<img src="${safeSignatureSrc(c.contract.signature)}"/>` : ''}</div><script>setTimeout(()=>window.print(),300)<\/script></body></html>`);
    w.document.close();
  };

  if (thanks) {
    return (
      <PortalFrame title="החוזה נחתם">
        <div className="animate-pop mt-10 text-center">
          <div className="relative mx-auto grid h-24 w-24 place-items-center rounded-full bg-good/15 text-good"><CheckCircle2 size={54} /></div>
          <h1 className="h-display mt-5 text-2xl font-semibold">תודה {c.name}!</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm text-muted">החוזה נחתם ונשמר. עותק נשלח אליך ואנחנו כבר מתכננות את הצילום.</p>
          {deposit && <div className="mx-auto mt-5 max-w-xs rounded-2xl bg-surface p-4 text-sm shadow-soft">לשריון התאריך נשארה מקדמה של <b>{money(deposit.amount)}</b>. {brand.ownerName} תשלח לך את פרטי התשלום.</div>}
          <button className="btn btn-primary btn-lg mt-6 w-full" onClick={() => nav('..', { relative: 'path' })}>המשך</button>
        </div>
      </PortalFrame>
    );
  }

  return (
    <PortalFrame title="חוזה צילום" back="">
      {!tpl && !c.contract.textSnapshot ? <p className="mt-10 text-center text-muted">טוענת את החוזה…</p> : (
        <>
          <article className="contract-text rounded-2xl bg-surface p-4 text-[14px] leading-7 shadow-soft" dangerouslySetInnerHTML={{ __html: miniMarkdown(text) }} />
          {signed ? (
            <div className="mt-5 rounded-2xl border border-good/30 bg-good/8 p-4 text-sm">
              <div className="flex items-center gap-2 font-semibold text-good"><CheckCircle2 size={18} /> החוזה נחתם</div>
              <div className="mt-1 text-muted">על ידי {c.contract.signerName} · {hebFull(new Date(c.contract.signedAt!))}</div>
              {c.contract.signature && <img src={c.contract.signature} alt="חתימה" className="mt-2 h-16 rounded-lg bg-white p-1" />}
              <button className="btn btn-outline btn-sm mt-3" onClick={printIt}><Printer size={15} /> הדפסה או שמירה כ-PDF</button>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <label className="flex items-start gap-3 rounded-2xl bg-surface p-4 shadow-soft">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[rgb(var(--accent))]" checked={read} onChange={(e) => setRead(e.target.checked)} />
                <span className="text-sm leading-6">קראתי את החוזה והסכמתי לתנאיו.</span>
              </label>
              <label className="flex items-start gap-3 rounded-2xl bg-surface p-4 shadow-soft">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-[rgb(var(--accent))]" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
                <span className="text-sm leading-6">מאשרת לפרסם תמונות מהצילום בחומרי השיווק של הסטודיו. <span className="text-muted">(לא חובה, אפשר להשאיר ריק)</span></span>
              </label>
              <div>
                <label className="label">שם החותמת</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="label">חתימה</label>
                <SignaturePad onChange={setSig} />
              </div>
              <button className="btn btn-accent btn-lg w-full" disabled={!ready} onClick={submit}>{busy ? 'שומרת…' : 'חתימה ושליחה'}</button>
              {!ready && <p className="text-center text-xs text-muted">כדי לחתום: לסמן שקראת, לכתוב שם ולחתום באצבע</p>}
            </div>
          )}
        </>
      )}
    </PortalFrame>
  );
}
