import { useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Modal, PhoneFrame, ToastProvider } from './ui';
import { BrandProvider } from '../brand';
import PortalApp from '../portal/PortalApp';
import { PREVIEW } from '../lib/env';

/** האזור של הלקוחה בתוך מסגרת הטלפון, בלי iframe: שורש React נפרד עם ניווט בזיכרון (אותו מסד נתונים) */
function PortalHost({ code, path }: { code: string; path: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const root: Root = createRoot(host.current);
    root.render(
      <MemoryRouter initialEntries={[`/c/${encodeURIComponent(code)}${path}`]}>
        <BrandProvider><ToastProvider>
          <Routes><Route path="/c/:code/*" element={<PortalApp />} /></Routes>
        </ToastProvider></BrandProvider>
      </MemoryRouter>,
    );
    return () => { setTimeout(() => root.unmount(), 0); };
  }, [code, path]);
  // transform יוצר הקשר למיקום קבוע, כך שחלונות ותצוגות מוגדלות נשארים בתוך הטלפון
  return <div ref={host} className="h-full w-full overflow-y-auto" style={{ transform: 'translateZ(0)' }} />;
}

/** תצוגת האזור האישי של הלקוחה בתוך מסגרת טלפון (אותו מסד נתונים, בלי להתחבר) */
export default function PortalPreview({ open, onClose, code, path = '' }: { open: boolean; onClose: () => void; code: string; path?: string }) {
  const src = `${location.href.split('#')[0]}#/c/${encodeURIComponent(code)}${path}`;
  return (
    <Modal open={open} onClose={onClose} title="כך הלקוחה רואה את זה בטלפון"
      footer={PREVIEW ? undefined : <a className="btn btn-outline" href={src} target="_blank" rel="noreferrer"><ExternalLink size={15} /> פתיחה בחלון נפרד</a>}>
      <div className="rounded-2xl bg-bg py-5">
        <PhoneFrame width={340}>
          {PREVIEW ? <PortalHost code={code} path={path} /> : <iframe title="portal" src={src} className="h-full w-full border-0" />}
        </PhoneFrame>
      </div>
      <p className="mt-3 text-center text-xs text-muted">מה שהלקוחה עושה כאן נשמר באמת (כולל חתימה ובחירת תמונות), כך שאפשר לבדוק את כל המסלול.</p>
    </Modal>
  );
}
