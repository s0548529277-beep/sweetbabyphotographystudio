import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PREVIEW } from './lib/env';
import './index.css';
import { BrandProvider } from './brand';
import { ToastProvider } from './components/ui';
import { ensureSeeded } from './lib/seed';
import { bootHost } from './lib/host';
import Shell from './studio/Shell';
import Today from './studio/Today';
import Clients from './studio/Clients';
import ClientPage from './studio/ClientPage';
import CullWorkspace from './studio/CullWorkspace';
import Albums from './studio/Albums';
import AlbumStudio from './studio/AlbumStudio';
import Create from './studio/Create';
import Names from './studio/Names';
import Fonts from './studio/Fonts';
import Messages from './studio/Messages';
import Insights from './studio/Insights';
import Settings from './studio/Settings';
import PortalApp from './portal/PortalApp';

function Boot() {
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState('מכינה את הסטודיו…');
  useEffect(() => {
    bootHost(setStep).then(() => ensureSeeded(setStep)).then(() => setReady(true)).catch((e) => { console.error(e); setStep('שגיאה בטעינה: ' + e?.message); });
  }, []);
  if (!ready) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg text-center">
        <div className="h-display text-3xl font-semibold text-brand">פריים</div>
        <div className="h-1.5 w-40 overflow-hidden rounded-full bg-brand/10"><div className="h-full w-1/2 animate-pulse rounded-full bg-accent" /></div>
        <div className="text-sm text-muted">{step}</div>
      </div>
    );
  }
  return (
    <Routes>
      <Route path="/c/:code/*" element={<PortalApp />} />
      <Route element={<Shell />}>
        <Route index element={<Today />} />
        <Route path="clients" element={<Clients />} />
        <Route path="clients/:id" element={<ClientPage />} />
        <Route path="clients/:id/cull" element={<CullWorkspace />} />
        <Route path="albums" element={<Albums />} />
        <Route path="albums/:clientId" element={<AlbumStudio />} />
        <Route path="create" element={<Create />} />
        <Route path="names" element={<Names />} />
        <Route path="fonts" element={<Fonts />} />
        <Route path="messages" element={<Messages />} />
        <Route path="insights" element={<Insights />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

// בתצוגה מקדימה (בתוך מארח שמגביל כתובות) הניווט נשמר בזיכרון; אחרת בכתובת, כדי שקישור ללקוחה יעבוד
const Router = PREVIEW ? MemoryRouter : HashRouter;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <BrandProvider>
        <ToastProvider>
          <Boot />
        </ToastProvider>
      </BrandProvider>
    </Router>
  </StrictMode>,
);
