import { useSearchParams } from 'react-router-dom';
import { Clapperboard, LayoutGrid, Palette, Sparkles } from 'lucide-react';
import EditStudio from './EditStudio';
import StyleLab from './StyleLab';
import CollageStudio from './CollageStudio';
import VideoStudio from './VideoStudio';

const TABS = [
  { k: 'edit', label: 'עריכת תמונות', icon: Palette },
  { k: 'style', label: 'הסגנון שלי', icon: Sparkles },
  { k: 'collage', label: 'קולאז׳ים', icon: LayoutGrid },
  { k: 'video', label: 'וידאו', icon: Clapperboard },
] as const;

export default function Create() {
  const [sp, setSp] = useSearchParams();
  const tab = TABS.find((t) => t.k === sp.get('tab'))?.k ?? 'edit';
  const go = (k: string) => { sp.set('tab', k); setSp(sp, { replace: true }); };
  return (
    <div>
      <div className="no-print mb-5 flex flex-wrap gap-1.5 rounded-full bg-ink/5 p-1 sm:w-fit">
        {TABS.map((t) => (
          <button key={t.k} onClick={() => go(t.k)} className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium sm:flex-none ${tab === t.k ? 'bg-surface text-brand shadow-soft' : 'text-muted hover:text-ink'}`}>
            <t.icon size={15} />{t.label}
          </button>
        ))}
      </div>
      {tab === 'edit' && <EditStudio />}
      {tab === 'style' && <StyleLab />}
      {tab === 'collage' && <CollageStudio />}
      {tab === 'video' && <VideoStudio />}
    </div>
  );
}
