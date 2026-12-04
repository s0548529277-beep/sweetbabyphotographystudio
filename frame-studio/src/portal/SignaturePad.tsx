import { useEffect, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';

/** משטח חתימה: עובד באצבע בטלפון ובעכבר */
export default function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [has, setHas] = useState(false);

  useEffect(() => {
    const c = ref.current!;
    const dpr = window.devicePixelRatio || 1;
    const r = c.getBoundingClientRect();
    c.width = r.width * dpr; c.height = r.height * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2B1F17';
  }, []);

  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent) => {
    ref.current!.setPointerCapture(e.pointerId);
    drawing.current = true; last.current = pos(e);
    const ctx = ref.current!.getContext('2d')!;
    ctx.beginPath(); ctx.arc(last.current.x, last.current.y, 1.1, 0, 7); ctx.fill();
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const p = pos(e); const ctx = ref.current!.getContext('2d')!;
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p;
    if (!has) setHas(true);
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false; last.current = null;
    // PNG שקוף
    onChange(ref.current!.toDataURL('image/png'));
  };
  const clear = () => {
    const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    setHas(false); onChange(null);
  };

  return (
    <div>
      <div className="relative rounded-2xl border-2 border-dashed border-line bg-white">
        <canvas ref={ref} className="h-36 w-full touch-none rounded-2xl" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        {!has && <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted">חותמים כאן עם האצבע</span>}
        <div className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-line" />
      </div>
      <button type="button" className="mt-1.5 inline-flex items-center gap-1 text-xs text-muted" onClick={clear}><Eraser size={13} /> ניקוי</button>
    </div>
  );
}
