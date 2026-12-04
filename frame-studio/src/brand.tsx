import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_BRAND, DEFAULT_POLICY, db, getKV } from './lib/db';
import type { Brand, FontAsset, Policy } from './lib/types';

const hexToRgb = (hex: string) => {
  const m = hex.replace('#', '');
  const n = parseInt(m.length === 3 ? m.split('').map((c) => c + c).join('') : m, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

interface Ctx { brand: Brand; policy: Policy }
const BrandCtx = createContext<Ctx>({ brand: DEFAULT_BRAND, policy: DEFAULT_POLICY });
export const useBrand = () => useContext(BrandCtx);

const loaded = new Set<string>();
export async function registerFont(f: FontAsset) {
  if (loaded.has(f.id)) return;
  try {
    const ff = new FontFace(f.family, await f.blob.arrayBuffer());
    await ff.load();
    document.fonts.add(ff);
    loaded.add(f.id);
  } catch (e) { console.warn('פונט לא נטען', f.family, e); }
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const kvBrand = useLiveQuery(() => getKV<Partial<Brand>>('brand', {}), []);
  const kvPolicy = useLiveQuery(() => getKV<Partial<Policy>>('policy', {}), []);
  const fonts = useLiveQuery(() => db.fonts.toArray(), []);
  const [, force] = useState(0);
  const brand: Brand = { ...DEFAULT_BRAND, ...(kvBrand ?? {}), colors: { ...DEFAULT_BRAND.colors, ...((kvBrand as Brand | undefined)?.colors ?? {}) } };
  const policy: Policy = { ...DEFAULT_POLICY, ...(kvPolicy ?? {}) };

  useEffect(() => {
    const r = document.documentElement.style;
    r.setProperty('--brand', hexToRgb(brand.colors.brand));
    r.setProperty('--accent', hexToRgb(brand.colors.accent));
    r.setProperty('--bg', hexToRgb(brand.colors.bg));
    r.setProperty('--ink', hexToRgb(brand.colors.ink));
    document.title = `${brand.name} · מערכת לצלמות`;
  }, [brand.colors.brand, brand.colors.accent, brand.colors.bg, brand.colors.ink, brand.name]);

  useEffect(() => {
    (async () => {
      for (const f of fonts ?? []) await registerFont(f);
      force((x) => x + 1);
    })();
  }, [fonts]);

  useEffect(() => {
    const r = document.documentElement.style;
    if (brand.fontFamily) {
      r.setProperty('--font-body', `'${brand.fontFamily}'`);
      r.setProperty('--font-display', `'${brand.fontFamily}'`);
    } else {
      r.setProperty('--font-body', `'Heebo'`);
      r.setProperty('--font-display', `'Rubik'`);
    }
  }, [brand.fontFamily, fonts]);

  return <BrandCtx.Provider value={{ brand, policy }}>{children}</BrandCtx.Provider>;
}
