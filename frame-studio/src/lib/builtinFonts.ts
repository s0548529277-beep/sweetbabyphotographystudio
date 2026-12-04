// פונטים מובנים (נטענים עם האפליקציה). אפשר להוסיף עוד בעמוד "פונטים".
export interface BuiltinFont { family: string; label: string; kind: 'handwriting' | 'display' | 'serif' | 'sans' }

export const BUILTIN_FONTS: BuiltinFont[] = [
  { family: 'Playpen Sans Hebrew', label: 'כתב יד עגול', kind: 'handwriting' },
  { family: 'Gveret Levin', label: 'כתב יד גברת לוין', kind: 'handwriting' },
  { family: 'Amatic SC', label: 'אמטיק (דק וגבוה)', kind: 'handwriting' },
  { family: 'Karantina', label: 'קרנטינה', kind: 'display' },
  { family: 'Suez One', label: 'סואץ', kind: 'serif' },
  { family: 'Frank Ruhl Libre', label: 'פרנק רהל', kind: 'serif' },
  { family: 'Varela Round', label: 'וארלה עגול', kind: 'sans' },
  { family: 'Alef', label: 'אלף', kind: 'sans' },
  { family: 'Heebo', label: 'היבו', kind: 'sans' },
  { family: 'Rubik', label: 'רוביק', kind: 'sans' },
];

export const SAMPLE_HE = 'נועם · כ״ב בתשרי';
