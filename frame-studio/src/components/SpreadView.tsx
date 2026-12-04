import type { CSSProperties } from 'react';
import { ALBUM_SIZES, type Album, type AlbumSizeKey, type Photo, type Spread } from '../lib/types';
import { layoutOf } from '../lib/albumLayout';
import { previewUrl, thumbUrl, useBlobUrl } from '../lib/images';
import type { NameDesign } from '../lib/types';

interface Props {
  spread: Spread;
  photos: Map<string, Photo>;
  size: AlbumSizeKey;
  className?: string;
  /** "thumb" לרשימות, "preview" לתצוגה גדולה */
  quality?: 'thumb' | 'preview';
  onSlotClick?: (index: number) => void;
  activeSlot?: number | null;
  showGutter?: boolean;
  fontFamily?: string;
}

export default function SpreadView({ spread, photos, size, className = '', quality = 'preview', onSlotClick, activeSlot, showGutter = true, fontFamily }: Props) {
  const s = ALBUM_SIZES[size];
  const rects = layoutOf(spread.layout).rects;
  const style: CSSProperties = { aspectRatio: `${s.w * 2} / ${s.h}`, background: spread.bg ?? '#FBF9F6', containerType: 'inline-size' };
  return (
    <div className={`relative w-full overflow-hidden shadow-lift ${className}`} style={style}>
      {rects.map((r, i) => {
        const pl = spread.slots[i];
        const p = pl?.photoId ? photos.get(pl.photoId) : undefined;
        const box: CSSProperties = { position: 'absolute', right: `${(1 - r[0] - r[2]) * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%` };
        return (
          <div key={i} style={box} onClick={onSlotClick ? () => onSlotClick(i) : undefined}
            className={`overflow-hidden bg-[#EFE9E1] ${onSlotClick ? 'cursor-pointer' : ''} ${activeSlot === i ? 'outline outline-[3px] -outline-offset-[3px] outline-accent' : ''}`}>
            {p ? (
              <img src={quality === 'thumb' ? thumbUrl(p) : previewUrl(p)} alt="" draggable={false}
                className="h-full w-full object-cover"
                style={{ objectPosition: `${pl.fx ?? 50}% ${pl.fy ?? 50}%`, transform: pl.zoom && pl.zoom > 1 ? `scale(${pl.zoom})` : undefined }} />
            ) : onSlotClick ? <div className="grid h-full w-full place-items-center text-[11px] text-muted">＋</div> : null}
          </div>
        );
      })}
      {showGutter && <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-black/10 to-transparent" />}
      {spread.caption && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[2.2%] text-center text-[clamp(8px,1.6cqw,22px)] tracking-wide text-[#5B4636]" style={{ fontFamily: fontFamily ?? spread.captionFont ?? 'inherit' }}>{spread.caption}</div>
      )}
    </div>
  );
}

/** כריכה: תמונה עם שם / עיצוב שם שקוף */
export function CoverView({ album, photos, designs, className = '' }: { album: Album; photos: Map<string, Photo>; designs: NameDesign[]; className?: string }) {
  const s = ALBUM_SIZES[album.sizeKey];
  const photo = album.coverPhotoId ? photos.get(album.coverPhotoId) : undefined;
  const design = designs.find((d) => d.id === album.coverNameDesignId);
  const dUrl = useBlobUrl(design?.png);
  return (
    <div className={`relative overflow-hidden bg-[#F4EEE6] shadow-lift ${className}`} style={{ aspectRatio: `${s.w} / ${s.h}`, containerType: 'inline-size' }}>
      {photo && <img src={previewUrl(photo)} alt="" className="absolute inset-[7%] bottom-[22%] h-[71%] w-[86%] object-cover" />}
      {dUrl
        ? <img src={dUrl} alt="" className="absolute inset-x-[8%] bottom-[3%] h-[17%] w-[84%] object-contain" style={{ filter: 'invert(.28) sepia(.4) saturate(.8)' }} />
        : album.coverText && <div className="absolute inset-x-0 bottom-[6%] text-center text-[clamp(10px,3.2cqw,26px)] tracking-wide text-[#5B4636]">{album.coverText}</div>}
    </div>
  );
}
