import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Copy, Mail, MessageCircle } from 'lucide-react';
import { Modal, useToast } from './ui';
import { db } from '../lib/db';
import { copyText } from '../lib/images';
import { buildVars, fillVars, photoStats, waLink } from '../lib/logic';
import { log, patchClient } from '../lib/ops';
import { useBrand } from '../brand';
import type { Brand, Client } from '../lib/types';

export function emailHtml(brand: Brand, body: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const linked = esc(body).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#B07A57">$1</a>').replace(/\n/g, '<br/>');
  return `<div dir="rtl" style="direction:rtl;text-align:right;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#2B1F17">
${linked}
<br/><br/>
<table dir="rtl" style="direction:rtl;border-top:1px solid #E7DED3;margin-top:8px;padding-top:12px"><tr>
${brand.logo ? `<td style="padding-left:14px"><img src="${brand.logo}" alt="" style="height:54px"/></td>` : ''}
<td style="font-size:13px;color:#5B4636;text-align:right"><strong>${esc(brand.ownerName)}</strong><br/>${esc(brand.name)}<br/>${esc(brand.phone)} · ${esc(brand.email)}</td>
</tr></table></div>`;
}

export default function Composer({ open, onClose, client, templateId }: { open: boolean; onClose: () => void; client: Client; templateId?: string }) {
  const { brand, policy } = useBrand();
  const toast = useToast();
  const templates = useLiveQuery(() => db.messages.toArray(), []) ?? [];
  const photos = useLiveQuery(() => db.photos.where('clientId').equals(client.id).toArray(), [client.id]) ?? [];
  const [tid, setTid] = useState(templateId ?? '');
  const [text, setText] = useState('');
  const [subject, setSubject] = useState('');
  useEffect(() => { if (open) setTid(templateId ?? templates.find((t) => t.stage === client.stage)?.id ?? templates[0]?.id ?? ''); }, [open, templateId, templates.length, client.stage]);
  const tpl = templates.find((t) => t.id === tid);
  const vars = useMemo(() => buildVars({ client, brand, policy, photos: photoStats(photos)[client.id] }), [client, brand, policy, photos]);
  useEffect(() => { if (tpl) { setText(fillVars(tpl.body, vars)); setSubject(fillVars(tpl.subject ?? tpl.name, vars)); } }, [tpl?.id, vars]);

  const logSend = (how: string) => patchClient(client.id, (c) => ({ activity: log(c, `${how}: ${tpl?.name ?? 'הודעה'}`) }));

  async function copyRich() {
    const html = emailHtml(brand, text);
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      toast('המייל הועתק, עם חתימה ויישור לימין. אפשר להדביק בג׳ימייל');
      logSend('הועתק מייל');
    } catch { toast((await copyText(text)) ? 'הועתק כטקסט' : 'ההעתקה נחסמה בדפדפן, אפשר לסמן ולהעתיק ידנית'); }
  }

  return (
    <Modal open={open} onClose={onClose} title={`הודעה ל${client.name}`} wide
      footer={<>
        <button className="btn btn-outline" onClick={async () => { toast((await copyText(text)) ? 'הטקסט הועתק' : 'ההעתקה נחסמה בדפדפן, אפשר לסמן ולהעתיק ידנית'); }}><Copy size={15} /> העתקת טקסט</button>
        <button className="btn btn-soft" onClick={copyRich}><Mail size={15} /> מייל מעוצב (עם חתימה)</button>
        <button className="btn btn-primary" onClick={() => { window.open(waLink(client.phone, text), '_blank'); logSend('נפתח וואטסאפ'); }}><MessageCircle size={15} /> פתיחה בוואטסאפ</button>
      </>}>
      <div className="grid gap-3">
        <label className="block"><span className="label">תבנית</span>
          <select className="input" value={tid} onChange={(e) => setTid(e.target.value)}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        {tpl?.channel !== 'whatsapp' && <label className="block"><span className="label">נושא המייל</span><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>}
        <label className="block"><span className="label">הטקסט (אפשר לערוך לפני שליחה)</span>
          <textarea className="input min-h-[220px] leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <p className="text-xs text-muted">הקישור והקוד האישי מתמלאים לבד. הודעה בוואטסאפ נפתחת מוכנה אצלך לשליחה, ומייל מועתק כבר מיושר לימין ועם החתימה והלוגו.</p>
      </div>
    </Modal>
  );
}
