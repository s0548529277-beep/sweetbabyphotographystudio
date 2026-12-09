// תזמון משותף לוידאו ולמוזיקה: מקצב חיתוכים שמואץ (כמו שעון שדוהר), כדי שהתמונה והצליל יתיישבו בדיוק.

/** זמני חיתוך מ-0 עד dur, כשהמרווח בין חיתוכים יורד גיאומטרית מ-p0 ל-p1 שניות */
export function rampTimes(dur: number, p0: number, p1: number): number[] {
  const out: number[] = [];
  let t = 0;
  while (t < dur - 1e-6) {
    out.push(t);
    t += p0 * Math.pow(p1 / p0, Math.min(1, t / dur));
  }
  return out;
}

export const FREEZE_RAMP = { dur: 14, p0: 1.0, p1: 0.075 };

/** רגע ההקפאה בסרטון "עצור את הזמן": הדופקים והקליק יחסיים לתחילת סצנת התריס */
export const FREEZE = { at: 14, beats: [0.55, 0.75, 1.5, 1.7], click: 0.95, openAt: 1.2, openEnd: 2.0 };
