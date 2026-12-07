import Dexie, { type Table } from 'dexie';
import type {
  Album, Brand, CaptionItem, Client, ContractTemplate, FontAsset, LookAsset, MessageTemplate, NameDesign, PackageDef, Photo, Policy,
} from './types';

export interface KV { key: string; value: unknown }

class StudioDB extends Dexie {
  clients!: Table<Client, string>;
  photos!: Table<Photo, string>;
  albums!: Table<Album, string>;
  contracts!: Table<ContractTemplate, string>;
  messages!: Table<MessageTemplate, string>;
  fonts!: Table<FontAsset, string>;
  designs!: Table<NameDesign, string>;
  captions!: Table<CaptionItem, string>;
  packages!: Table<PackageDef, string>;
  kv!: Table<KV, string>;
  looks!: Table<LookAsset, string>;

  constructor() {
    super('frame-studio');
    this.version(1).stores({
      clients: 'id, code, stage, done, shootDate, createdAt',
      photos: 'id, clientId, [clientId+order], cull, groupId',
      albums: 'id, clientId',
      contracts: 'id',
      messages: 'id, stage',
      fonts: 'id, family',
      designs: 'id, clientId, kind',
      captions: 'id',
      packages: 'id',
      kv: 'key',
    });
    // גרסה 2: לוקים (LUT) לסטודיו העריכה. נשמרים במחשב הזה בלבד ואינם מסונכרנים לאתר
    this.version(2).stores({ looks: 'id, group' });
  }
}

export const db = new StudioDB();

export const DEFAULT_BRAND: Brand = {
  name: 'סטודיו הדגמה',
  tagline: 'צילומי משפחה וילדים',
  ownerName: 'מיכל',
  phone: '050-0000000',
  email: 'studio@example.com',
  colors: { brand: '#5B4636', accent: '#B07A57', bg: '#F7F3EE', ink: '#2B1F17' },
  city: 'בית שמש',
  lat: 31.7469,
  lon: 34.9886,
  tz: 'Asia/Jerusalem',
};

export const DEFAULT_POLICY: Policy = {
  photoReality: 15,
  albumCorrection: 60,
  outdoorSurcharge: 150,
  returningDiscountPct: 10,
  lockDownloadsUntilPaid: true,
  reminderDays: 3,
};

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key);
  return (row ? (row.value as T) : fallback);
}
export async function setKV<T>(key: string, value: T) {
  await db.kv.put({ key, value });
}

export async function getBrand(): Promise<Brand> {
  return { ...DEFAULT_BRAND, ...(await getKV<Partial<Brand>>('brand', {})) };
}
export async function getPolicy(): Promise<Policy> {
  return { ...DEFAULT_POLICY, ...(await getKV<Partial<Policy>>('policy', {})) };
}
