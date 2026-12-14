// Extra photos of the house (config.gallery) as a quiet contact sheet; every picture opens in the shared lightbox.
import { useState } from "react";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import { thumbOf } from "./house-utils";

export function HouseGallery({ photos }: { photos: string[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  return (
    <section className="bg-[var(--h-sand)] py-16 md:py-24" aria-labelledby="house-gallery-title">
      <div className="mx-auto w-full max-w-[1320px] px-6 md:px-10">
        <h2 id="house-gallery-title" className="sr-only">
          עוד מהסטודיו
        </h2>
        <ul className="columns-2 gap-3 md:columns-3 md:gap-5 lg:columns-4">
          {photos.map((p, i) => (
            <li key={p} className="mb-3 break-inside-avoid md:mb-5">
              <button
                type="button"
                onClick={() => setOpen(i)}
                aria-label={`הגדלת תמונה ${i + 1} מתוך ${photos.length}`}
                className="block w-full overflow-hidden bg-[var(--h-wash)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-clay)]"
              >
                <img src={thumbOf(p)} alt="" loading="lazy" decoding="async" className="block h-auto w-full" />
              </button>
            </li>
          ))}
        </ul>
      </div>
      {open !== null && (
        <PhotoLightbox images={photos.map((u, i) => ({ id: String(i), url: u }))} startIndex={open} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}
