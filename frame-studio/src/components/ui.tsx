import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { X, Check } from 'lucide-react';

// ---------- Modal ----------
export function Modal({ open, onClose, title, children, wide, footer }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`animate-pop flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-surface shadow-lift sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
        <div className="flex items-center justify-between gap-3 border-b border-line/70 px-5 py-4">
          <h3 className="h-display text-lg font-semibold">{title}</h3>
          <button className="btn btn-ghost btn-sm !rounded-full !p-1.5" onClick={onClose} aria-label="סגירה"><X size={18} /></button>
        </div>
        <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/70 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Toast ----------
type Toast = { id: number; text: string; tone: 'ok' | 'bad' };
const ToastCtx = createContext<(text: string, tone?: 'ok' | 'bad') => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: 'ok' | 'bad' = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div key={t.id} className={`animate-rise pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-white shadow-lift ${t.tone === 'ok' ? 'bg-brand' : 'bg-bad'}`}>
            {t.tone === 'ok' && <Check size={16} />}{t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- קטנים ----------
export function Chip({ tone = 'muted', children, className = '' }: { tone?: 'muted' | 'good' | 'warn' | 'bad' | 'brand' | 'accent'; children: ReactNode; className?: string }) {
  const m = {
    muted: 'bg-ink/5 text-ink/70', good: 'bg-good/15 text-good', warn: 'bg-warn/15 text-warn',
    bad: 'bg-bad/12 text-bad', brand: 'bg-brand/10 text-brand', accent: 'bg-accent/15 text-accent',
  }[tone];
  return <span className={`chip ${m} ${className}`}>{children}</span>;
}

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

export function Empty({ icon, title, sub, action }: { icon?: ReactNode; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl2 border border-dashed border-line bg-surface/60 px-6 py-12 text-center">
      {icon && <div className="text-3xl">{icon}</div>}
      <div className="h-display text-base font-semibold">{title}</div>
      {sub && <div className="max-w-sm text-sm text-muted">{sub}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Progress({ value, max, tone = 'brand' }: { value: number; max: number; tone?: 'brand' | 'good' | 'warn' | 'bad' }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  const c = { brand: 'bg-brand', good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad' }[tone];
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-ink/8" style={{ background: 'rgb(var(--ink) / .08)' }}>
      <div className={`h-full rounded-full transition-all ${c}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function SectionTitle({ icon, children, right }: { icon?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="h-display flex items-center gap-2 text-base font-semibold">{icon}{children}</h2>
      {right}
    </div>
  );
}

export function useConfirm() {
  const [state, setState] = useState<{ text: string; ok: string; resolve: (v: boolean) => void } | null>(null);
  const ask = useCallback((text: string, ok = 'אישור') => new Promise<boolean>((resolve) => setState({ text, ok, resolve })), []);
  const node = state && (
    <Modal open onClose={() => { state.resolve(false); setState(null); }} title="לאשר?"
      footer={<>
        <button className="btn btn-outline" onClick={() => { state.resolve(false); setState(null); }}>ביטול</button>
        <button className="btn btn-primary" onClick={() => { state.resolve(true); setState(null); }}>{state.ok}</button>
      </>}>
      <p className="text-sm leading-relaxed">{state.text}</p>
    </Modal>
  );
  return { ask, node };
}

/** מסגרת טלפון לתצוגת לקוחה */
export function PhoneFrame({ children, width = 320 }: { children: ReactNode; width?: number }) {
  return (
    <div className="mx-auto rounded-[2.4rem] bg-ink p-2.5 shadow-lift" style={{ width: width + 20 }}>
      <div className="relative overflow-hidden rounded-[1.9rem] bg-surface" style={{ width, height: 640 }}>
        <div className="absolute left-1/2 top-2 z-10 h-5 w-24 -translate-x-1/2 rounded-full bg-ink" />
        {children}
      </div>
    </div>
  );
}

export function useInterval(fn: () => void, ms: number) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => { const t = setInterval(() => ref.current(), ms); return () => clearInterval(t); }, [ms]);
}
