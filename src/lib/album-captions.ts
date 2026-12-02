// Album captions library: original Hebrew title styles drawn on a <canvas> with a transparent background,
// so the owner can type a title, pick a style and download a PNG to place in a printed album.
// Everything runs in the browser; nothing is saved on the server.
// Every style draws on a fixed design canvas (W x H) centred on (CX, CY); render() scales it and crops
// the empty transparent margins, so the PNG is exactly as big as the caption itself.

export const W = 3200;
export const H = 1400;
const CX = W / 2;
const CY = H / 2;
const MAX_W = 2900;

export type CaptionParams = { title: string; sub: string; color: string; accent: string; /** English line used by the Hebrew + English combinations */ en?: string; /** birth details (פרטי לידה) */ birthTime?: string; birthWeight?: string; birthPlace?: string; /** birth date yyyy-mm-dd: shown as Hebrew date in letters + Gregorian date */ birthDate?: string; /** English name shown under the Hebrew name */ birthNameEn?: string; /** long text, one line per row (poem / blessing) */ poem?: string; /** letter size: title / everything else (1 = as designed) */ titleScale?: number; subScale?: number; /** English letters: as typed, ALL CAPS or all small */ letterCase?: "as" | "upper" | "lower"; /** photo placed in the style's photo window (Polaroid); stays in the browser */ photo?: HTMLImageElement | null; /** Hebrew handwriting font chosen by the owner (e.g. a font from her computer); replaces Amatic SC */ heHandFont?: string; /** font chosen for the title in every style (empty = as designed) */ titleFont?: string; /** font chosen for the line under the title in every style */ subFont?: string };

export type CaptionCategory = { id: string; label: string };

export const CAPTION_CATEGORIES: CaptionCategory[] = [
  { id: "combos", label: "שילובי עברית ואנגלית" },
  { id: "birth", label: "פרטי לידה" },
  { id: "inspo", label: "בהשראת הדוגמאות" },
  { id: "ideas", label: "רעיונות מיוחדים" },
  { id: "covers", label: "כריכות אלבום" },
  { id: "leafheart", label: "עלים ולבבות בצורות" },
  { id: "circle", label: "עיגולים וכיתוב מעגלי" },
  { id: "elegant", label: "אלגנטי" },
  { id: "gold", label: "זהב" },
  { id: "soft", label: "רך וכתב יד" },
  { id: "modern", label: "מודרני" },
  { id: "kids", label: "ילדים" },
  { id: "ribbon", label: "סרטים ותוויות" },
  { id: "vintage", label: "וינטג׳ וחותמות" },
  { id: "nature", label: "עלים ולבבות" },
  { id: "date", label: "תאריכים" },
];

export type CaptionStyle = {
  id: string;
  cat: string;
  name: string;
  color: string;
  accent: string;
  /** true when the style draws its own colours (gold gradients) and ignores the colour pickers */
  fixedColors?: boolean;
  /** true when the style has a window a photo can be put in */
  photoSlot?: boolean;
  draw: (c: CanvasRenderingContext2D, p: CaptionParams) => void;
};

/** Google Fonts with Hebrew used by the styles (loaded only on the captions page). */
export const CAPTION_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@300;500;700&family=Bellefair&family=Heebo:wght@200;400;800;900&family=Rubik:wght@400;700;900&family=Suez+One&family=Secular+One&family=Amatic+SC:wght@700&family=Karantina:wght@400;700&family=Varela+Round&family=Fredoka:wght@500;700&family=David+Libre:wght@400;700&family=Great+Vibes&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Montserrat:wght@300;600&family=Dancing+Script:wght@500;700&family=Cinzel:wght@400;600&family=Allura&family=Sacramento&family=Monsieur+La+Doulaise&family=Josefin+Sans:wght@300;600&family=Cormorant+Garamond:ital,wght@0,400;1,400&display=swap";

export const CAPTION_FONT_FACES = [
  "300 40px 'Frank Ruhl Libre'",
  "500 40px 'Frank Ruhl Libre'",
  "700 40px 'Frank Ruhl Libre'",
  "400 40px 'Bellefair'",
  "200 40px 'Heebo'",
  "400 40px 'Heebo'",
  "800 40px 'Heebo'",
  "900 40px 'Heebo'",
  "400 40px 'Rubik'",
  "700 40px 'Rubik'",
  "900 40px 'Rubik'",
  "400 40px 'Suez One'",
  "400 40px 'Secular One'",
  "700 40px 'Amatic SC'",
  "400 40px 'Karantina'",
  "700 40px 'Karantina'",
  "400 40px 'Varela Round'",
  "500 40px 'Fredoka'",
  "700 40px 'Fredoka'",
  "400 40px 'David Libre'",
  "700 40px 'David Libre'",
  "400 40px 'Great Vibes'",
  "400 40px 'Playfair Display'",
  "700 40px 'Playfair Display'",
  "300 40px 'Montserrat'",
  "600 40px 'Montserrat'",
  "500 40px 'Dancing Script'",
  "400 40px 'Cinzel'",
  "400 40px 'Allura'",
  "400 40px 'Sacramento'",
  "400 40px 'Monsieur La Doulaise'",
  "300 40px 'Josefin Sans'",
  "400 40px 'Cormorant Garamond'",
];

// ---------- drawing helpers ----------

type TextOpts = {
  fill?: string | CanvasGradient;
  stroke?: string | CanvasGradient;
  strokeW?: number;
  spacing?: number;
  shadow?: { color: string; blur: number; x?: number; y?: number };
  align?: CanvasTextAlign;
  /** widest the text may be (circles and frames); default MAX_W */
  maxW?: number;
  alpha?: number;
  /** rotation in radians around (x, y) */
  rotate?: number;
};

function font(weight: number | string, size: number, family: string) {
  return `${weight} ${size}px '${family.replace(/['"\\]/g, "")}', 'Assistant', sans-serif`;
}

function setSpacing(c: CanvasRenderingContext2D, px: number) {
  // letterSpacing is supported in current Chrome / Safari / Firefox; older browsers simply ignore it.
  (c as unknown as { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** Shrinks the font size until the text fits MAX_W (long names stay inside the canvas). */
function fit(c: CanvasRenderingContext2D, s: string, weight: number | string, size: number, family: string, spacing = 0, maxW = MAX_W) {
  let sz = size;
  for (let i = 0; i < 30; i++) {
    c.font = font(weight, sz, family);
    setSpacing(c, spacing * (sz / size));
    if (c.measureText(s).width <= maxW) break;
    sz *= 0.92;
  }
  return sz;
}

// Letter-size choice of the current render: the title gets titleScale, every other text subScale.
let curTitle = "";
/** Hebrew handwriting font for this render (owner's choice), empty = Amatic SC */
let curHeHand = "";
let curTitleScale = 1;
/** Fonts chosen by the owner for the title / the line under it (empty = the style's own font) */
let curTitleFont = "";
let curSub = "";
let curSubFont = "";
function famFor(s: string, family: string) {
  if (curTitleFont && s === curTitle) return curTitleFont;
  if (curSubFont && curSub && s === curSub) return curSubFont;
  return family;
}
let curSubScale = 1;
function scaled(s: string, size: number) {
  return size * (s === curTitle ? curTitleScale : curSubScale);
}

function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, weight: number | string, size: number, family: string, o: TextOpts = {}) {
  if (!s) return { w: 0, size };
  family = famFor(s, family);
  size = scaled(s, size);
  const sp = o.spacing ?? 0;
  const sz = fit(c, s, weight, size, family, sp, o.maxW);
  c.save();
  c.font = font(weight, sz, family);
  setSpacing(c, sp * (sz / size));
  // Hebrew text right-to-left, English left-to-right (combinations mix both).
  c.direction = /[\u0590-\u05FF]/.test(s) ? "rtl" : "ltr";
  c.textAlign = o.align ?? "center";
  if (o.alpha !== undefined) c.globalAlpha = o.alpha;
  if (o.rotate) {
    c.translate(x, y);
    c.rotate(o.rotate);
    x = 0;
    y = 0;
  }
  c.textBaseline = "middle";
  if (o.shadow) {
    c.shadowColor = o.shadow.color;
    c.shadowBlur = o.shadow.blur;
    c.shadowOffsetX = o.shadow.x ?? 0;
    c.shadowOffsetY = o.shadow.y ?? 0;
  }
  if (o.stroke) {
    c.lineJoin = "round";
    c.lineWidth = o.strokeW ?? 8;
    c.strokeStyle = o.stroke;
    c.strokeText(s, x, y);
    c.shadowColor = "transparent";
  }
  if (o.fill) {
    c.fillStyle = o.fill;
    c.fillText(s, x, y);
  }
  const w = c.measureText(s).width;
  c.restore();
  return { w, size: sz };
}

function measure(c: CanvasRenderingContext2D, s: string, weight: number | string, size: number, family: string, spacing = 0) {
  family = famFor(s, family);
  size = scaled(s, size);
  const sz = fit(c, s, weight, size, family, spacing);
  c.save();
  c.font = font(weight, sz, family);
  setSpacing(c, spacing * (sz / size));
  const w = c.measureText(s).width;
  c.restore();
  return { w, size: sz };
}

function line(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string | CanvasGradient, w = 4) {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = w;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
  c.restore();
}

function diamond(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string | CanvasGradient) {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y - r);
  c.lineTo(x + r, y);
  c.lineTo(x, y + r);
  c.lineTo(x - r, y);
  c.closePath();
  c.fill();
  c.restore();
}

function heart(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(s / 100, s / 100);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, 30);
  c.bezierCurveTo(-60, -10, -40, -70, 0, -40);
  c.bezierCurveTo(40, -70, 60, -10, 0, 30);
  c.fill();
  c.restore();
}

function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, points = 5) {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = (Math.PI / points) * i - Math.PI / 2;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
  c.restore();
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function goldGrad(c: CanvasRenderingContext2D, y: number, h: number) {
  const g = c.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  g.addColorStop(0, "#f7e7b4");
  g.addColorStop(0.35, "#d8b260");
  g.addColorStop(0.55, "#b8893a");
  g.addColorStop(0.75, "#e9cf86");
  g.addColorStop(1, "#a67a2e");
  return g;
}

function roseGoldGrad(c: CanvasRenderingContext2D, y: number, h: number) {
  const g = c.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  g.addColorStop(0, "#f6d5c6");
  g.addColorStop(0.4, "#d99c87");
  g.addColorStop(0.6, "#b7735f");
  g.addColorStop(1, "#e8b7a3");
  return g;
}

function leafBranch(c: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, color: string, len = 520) {
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 7;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(len * 0.5, -len * 0.18, len, -len * 0.02);
  c.stroke();
  const n = 7;
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    const px = len * t;
    const py = -len * 0.18 * 4 * t * (1 - t) * 0.5 - len * 0.02 * t;
    for (const side of [-1, 1]) {
      c.save();
      c.translate(px, py);
      c.rotate(side * 0.7 - 0.25);
      c.beginPath();
      c.ellipse(0, side * -28, 16, 38, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }
  c.restore();
}

// ---------- styles ----------

export const CAPTION_STYLES: CaptionStyle[] = [
  // אלגנטי
  {
    id: "fine-lines",
    cat: "elegant",
    name: "קווים עדינים",
    color: "#4a2f26",
    accent: "#b89a7a",
    draw(c, p) {
      const t = text(c, p.title, CX, CY - 40, 300, 260, "Frank Ruhl Libre", { fill: p.color, spacing: 6 });
      const gap = 70;
      const half = t.w / 2 + gap;
      line(c, CX - half - 360, CY - 40, CX - half, CY - 40, p.accent, 5);
      line(c, CX + half, CY - 40, CX + half + 360, CY - 40, p.accent, 5);
      text(c, p.sub, CX, CY + 150, 400, 80, "Heebo", { fill: p.accent, spacing: 22 });
    },
  },
  {
    id: "diamond",
    cat: "elegant",
    name: "יהלום",
    color: "#3e3029",
    accent: "#c4a27a",
    draw(c, p) {
      text(c, p.title, CX, CY - 80, 400, 280, "Bellefair", { fill: p.color, spacing: 4 });
      line(c, CX - 380, CY + 90, CX - 40, CY + 90, p.accent, 4);
      line(c, CX + 40, CY + 90, CX + 380, CY + 90, p.accent, 4);
      diamond(c, CX, CY + 90, 20, p.accent);
      text(c, p.sub, CX, CY + 200, 400, 76, "Bellefair", { fill: p.color, spacing: 18 });
    },
  },
  {
    id: "airy",
    cat: "elegant",
    name: "מרווח ואוורירי",
    color: "#5a4a42",
    accent: "#a89383",
    draw(c, p) {
      text(c, p.title, CX, CY - 40, 200, 240, "Heebo", { fill: p.color, spacing: 60 });
      text(c, p.sub, CX, CY + 140, 400, 70, "Heebo", { fill: p.accent, spacing: 30 });
    },
  },
  {
    id: "serif-bold",
    cat: "elegant",
    name: "סריף חגיגי",
    color: "#2f2420",
    accent: "#9c7b5b",
    draw(c, p) {
      text(c, p.sub, CX, CY - 200, 400, 74, "David Libre", { fill: p.accent, spacing: 16 });
      text(c, p.title, CX, CY, 700, 300, "Frank Ruhl Libre", { fill: p.color });
      diamond(c, CX - 90, CY + 190, 10, p.accent);
      diamond(c, CX, CY + 190, 14, p.accent);
      diamond(c, CX + 90, CY + 190, 10, p.accent);
    },
  },

  // זהב
  {
    id: "gold-classic",
    cat: "gold",
    name: "זהב קלאסי",
    color: "#b8893a",
    accent: "#8a6a3a",
    fixedColors: true,
    draw(c, p) {
      text(c, p.title, CX, CY - 50, 400, 300, "Suez One", {
        fill: goldGrad(c, CY - 50, 300),
        shadow: { color: "rgba(80,50,10,0.35)", blur: 14, y: 8 },
      });
      text(c, p.sub, CX, CY + 160, 400, 80, "Heebo", { fill: goldGrad(c, CY + 160, 80), spacing: 20 });
    },
  },
  {
    id: "gold-lines",
    cat: "gold",
    name: "זהב בין קווים",
    color: "#b8893a",
    accent: "#b8893a",
    fixedColors: true,
    draw(c, p) {
      const g = goldGrad(c, CY, 300);
      const t = measure(c, p.title, 300, 260, "Frank Ruhl Libre", 8);
      const half = Math.max(t.w / 2 + 60, 420);
      line(c, CX - half, CY - 190, CX + half, CY - 190, goldGrad(c, CY - 190, 10), 4);
      line(c, CX - half, CY + 110, CX + half, CY + 110, goldGrad(c, CY + 110, 10), 4);
      text(c, p.title, CX, CY - 40, 300, 260, "Frank Ruhl Libre", { fill: g, spacing: 8 });
      text(c, p.sub, CX, CY + 210, 400, 72, "Heebo", { fill: goldGrad(c, CY + 210, 72), spacing: 24 });
    },
  },
  {
    id: "gold-outline",
    cat: "gold",
    name: "מתאר זהב",
    color: "#b8893a",
    accent: "#b8893a",
    fixedColors: true,
    draw(c, p) {
      text(c, p.title, CX, CY - 40, 900, 300, "Rubik", { stroke: goldGrad(c, CY - 40, 300), strokeW: 9 });
      text(c, p.sub, CX, CY + 160, 700, 80, "Rubik", { fill: goldGrad(c, CY + 160, 80), spacing: 26 });
    },
  },
  {
    id: "rose-gold",
    cat: "gold",
    name: "זהב ורוד",
    color: "#b7735f",
    accent: "#b7735f",
    fixedColors: true,
    draw(c, p) {
      text(c, p.title, CX, CY - 50, 400, 300, "Bellefair", {
        fill: roseGoldGrad(c, CY - 50, 300),
        shadow: { color: "rgba(120,60,40,0.25)", blur: 10, y: 6 },
      });
      heart(c, CX, CY + 150, 60, "#d99c87");
      text(c, p.sub, CX, CY + 250, 400, 72, "Bellefair", { fill: roseGoldGrad(c, CY + 210, 72), spacing: 16 });
    },
  },

  // רך וכתב יד
  {
    id: "chalk",
    cat: "soft",
    name: "כתב יד",
    color: "#4a3a33",
    accent: "#c98e8e",
    draw(c, p) {
      text(c, p.title, CX, CY - 40, 700, 380, "Amatic SC", { fill: p.color, spacing: 6 });
      text(c, p.sub, CX, CY + 180, 700, 120, "Amatic SC", { fill: p.accent, spacing: 8 });
    },
  },
  {
    id: "tall",
    cat: "soft",
    name: "צר וגבוה",
    color: "#3d3a35",
    accent: "#8fa48a",
    draw(c, p) {
      text(c, p.title, CX, CY - 40, 700, 440, "Karantina", { fill: p.color, spacing: 10 });
      text(c, p.sub, CX, CY + 210, 400, 110, "Karantina", { fill: p.accent, spacing: 14 });
    },
  },
  {
    id: "round-soft",
    cat: "soft",
    name: "עגול רך",
    color: "#b07d86",
    accent: "#9fb3a3",
    draw(c, p) {
      text(c, p.title, CX, CY - 40, 400, 260, "Varela Round", { fill: p.color });
      const t = measure(c, p.sub || " ", 400, 78, "Varela Round", 10);
      const w = Math.max(t.w + 120, 300);
      if (p.sub) {
        c.save();
        c.fillStyle = p.accent;
        c.globalAlpha = 0.25;
        roundRect(c, CX - w / 2, CY + 110, w, 120, 60);
        c.fill();
        c.restore();
        text(c, p.sub, CX, CY + 170, 400, 78, "Varela Round", { fill: p.color, spacing: 10 });
      }
    },
  },

  // מודרני
  {
    id: "bold",
    cat: "modern",
    name: "בולט",
    color: "#2b2b2b",
    accent: "#c75b5b",
    draw(c, p) {
      text(c, p.title, CX, CY - 40, 900, 320, "Rubik", { fill: p.color });
      text(c, p.sub, CX, CY + 170, 700, 80, "Rubik", { fill: p.accent, spacing: 30 });
    },
  },
  {
    id: "outline-shadow",
    cat: "modern",
    name: "מתאר עם צל",
    color: "#2f3e46",
    accent: "#e9a39b",
    draw(c, p) {
      text(c, p.title, CX + 18, CY - 22, 900, 320, "Heebo", { fill: p.accent });
      text(c, p.title, CX, CY - 40, 900, 320, "Heebo", { stroke: p.color, strokeW: 8 });
      text(c, p.sub, CX, CY + 170, 800, 76, "Heebo", { fill: p.color, spacing: 26 });
    },
  },
  {
    id: "marker",
    cat: "modern",
    name: "מרקר",
    color: "#222222",
    accent: "#f4d35e",
    draw(c, p) {
      const t = measure(c, p.title, 800, 260, "Heebo");
      c.save();
      c.fillStyle = p.accent;
      c.translate(CX, CY - 10);
      c.rotate(-0.02);
      c.fillRect(-t.w / 2 - 50, -40, t.w + 100, 150);
      c.restore();
      text(c, p.title, CX, CY - 40, 800, 260, "Heebo", { fill: p.color });
      text(c, p.sub, CX, CY + 200, 400, 76, "Heebo", { fill: p.color, spacing: 20 });
    },
  },
  {
    id: "box",
    cat: "modern",
    name: "מסגרת קו",
    color: "#333333",
    accent: "#333333",
    draw(c, p) {
      const t = measure(c, p.title, 400, 240, "Rubik", 14);
      const s = measure(c, p.sub || " ", 400, 70, "Rubik", 24);
      const w = Math.max(t.w, s.w) + 220;
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 7;
      c.strokeRect(CX - w / 2, CY - 230, w, p.sub ? 430 : 340);
      c.restore();
      text(c, p.title, CX, CY - 60, 400, 240, "Rubik", { fill: p.color, spacing: 14 });
      text(c, p.sub, CX, CY + 110, 400, 70, "Rubik", { fill: p.color, spacing: 24 });
    },
  },

  // ילדים
  {
    id: "rainbow",
    cat: "kids",
    name: "צבעוני",
    color: "#ffffff",
    accent: "#ffffff",
    draw(c, p) {
      const palette = ["#f28b82", "#fbbc04", "#81c995", "#78d9ec", "#c58af9", "#f6aea9"];
      const chars = Array.from(p.title);
      const fam = famFor(p.title, "Fredoka");
      const size = fit(c, p.title, 700, 300, fam, 10);
      c.save();
      c.font = font(700, size, fam);
      setSpacing(c, 10 * (size / 300));
      const total = c.measureText(p.title).width;
      c.restore();
      // Hebrew is right-to-left: the first letter is drawn at the right edge.
      let x = CX + total / 2;
      chars.forEach((ch, i) => {
        c.save();
        c.font = font(700, size, fam);
        setSpacing(c, 10 * (size / 300));
        const cw = c.measureText(ch).width;
        c.restore();
        const y = CY - 40 + (i % 2 === 0 ? -10 : 12);
        text(c, ch, x - cw / 2, y, 700, size, fam, {
          fill: palette[i % palette.length],
          stroke: p.color,
          strokeW: 22,
          shadow: { color: "rgba(0,0,0,0.12)", blur: 10, y: 6 },
        });
        x -= cw;
      });
      text(c, p.sub, CX, CY + 180, 700, 90, fam, { fill: "#7a6a8a", stroke: p.accent, strokeW: 14, spacing: 8 });
    },
  },
  {
    id: "bubble",
    cat: "kids",
    name: "בועה",
    color: "#7fb7d6",
    accent: "#ffffff",
    draw(c, p) {
      text(c, p.title, CX, CY - 40, 400, 300, "Secular One", {
        fill: p.color,
        stroke: p.accent,
        strokeW: 34,
        shadow: { color: "rgba(0,0,0,0.18)", blur: 18, y: 10 },
      });
      text(c, p.sub, CX, CY + 170, 400, 90, "Secular One", { fill: p.color, stroke: p.accent, strokeW: 16 });
    },
  },
  {
    id: "stars",
    cat: "kids",
    name: "כוכבים",
    color: "#5b6fa6",
    accent: "#f5c84c",
    draw(c, p) {
      const t = text(c, p.title, CX, CY - 40, 700, 280, "Fredoka", { fill: p.color });
      const half = t.w / 2;
      star(c, CX - half - 110, CY - 120, 46, p.accent);
      star(c, CX - half - 60, CY + 40, 26, p.accent);
      star(c, CX + half + 100, CY - 90, 34, p.accent);
      star(c, CX + half + 150, CY + 50, 50, p.accent);
      text(c, p.sub, CX, CY + 160, 500, 84, "Fredoka", { fill: p.accent, spacing: 8 });
    },
  },

  // סרטים ותוויות
  {
    id: "ribbon",
    cat: "ribbon",
    name: "סרט",
    color: "#ffffff",
    accent: "#c98e8e",
    draw(c, p) {
      const t = measure(c, p.title, 400, 200, "Suez One", 6);
      const w = t.w + 200;
      const h = 250;
      const x = CX - w / 2;
      const y = CY - 60 - h / 2;
      c.save();
      // tails
      c.fillStyle = shade(p.accent, -0.2);
      for (const side of [-1, 1]) {
        const ex = side < 0 ? x : x + w;
        c.beginPath();
        c.moveTo(ex, y + 40);
        c.lineTo(ex + side * 170, y + 40);
        c.lineTo(ex + side * 110, y + 40 + h / 2);
        c.lineTo(ex + side * 170, y + 40 + h);
        c.lineTo(ex, y + 40 + h);
        c.closePath();
        c.fill();
      }
      c.fillStyle = p.accent;
      c.fillRect(x, y, w, h);
      c.restore();
      text(c, p.title, CX, CY - 60, 400, 200, "Suez One", { fill: p.color, spacing: 6 });
      text(c, p.sub, CX, CY + 190, 400, 80, "Heebo", { fill: p.accent, spacing: 20 });
    },
  },
  {
    id: "pill",
    cat: "ribbon",
    name: "תווית עגולה",
    color: "#ffffff",
    accent: "#8fa48a",
    draw(c, p) {
      const t = measure(c, p.title, 700, 200, "Rubik", 8);
      const w = t.w + 260;
      c.save();
      c.fillStyle = p.accent;
      roundRect(c, CX - w / 2, CY - 170, w, 260, 130);
      c.fill();
      c.restore();
      text(c, p.title, CX, CY - 40, 700, 200, "Rubik", { fill: p.color, spacing: 8 });
      text(c, p.sub, CX, CY + 180, 400, 76, "Rubik", { fill: p.accent, spacing: 22 });
    },
  },
  {
    id: "note",
    cat: "ribbon",
    name: "פתק עם סלוטייפ",
    color: "#4a3a33",
    accent: "#fdf6e3",
    draw(c, p) {
      const t = measure(c, p.title, 700, 220, "Amatic SC", 4);
      const s = measure(c, p.sub || " ", 700, 100, "Amatic SC", 4);
      const w = Math.max(t.w, s.w) + 240;
      const h = p.sub ? 470 : 360;
      c.save();
      c.translate(CX, CY);
      c.rotate(-0.025);
      c.shadowColor = "rgba(0,0,0,0.18)";
      c.shadowBlur = 24;
      c.shadowOffsetY = 12;
      c.fillStyle = p.accent;
      c.fillRect(-w / 2, -h / 2, w, h);
      c.shadowColor = "transparent";
      c.fillStyle = "rgba(220,205,170,0.75)";
      c.save();
      c.translate(0, -h / 2);
      c.rotate(0.06);
      c.fillRect(-120, -36, 240, 72);
      c.restore();
      c.restore();
      text(c, p.title, CX, CY - (p.sub ? 50 : 0), 700, 220, "Amatic SC", { fill: p.color, spacing: 4 });
      text(c, p.sub, CX, CY + 120, 700, 100, "Amatic SC", { fill: p.color, spacing: 4 });
    },
  },

  // וינטג׳ וחותמות
  {
    id: "stamp",
    cat: "vintage",
    name: "חותמת עגולה",
    color: "#6b4f3f",
    accent: "#6b4f3f",
    draw(c, p) {
      const r = 520;
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 10;
      c.beginPath();
      c.arc(CX, CY, r, 0, Math.PI * 2);
      c.stroke();
      c.lineWidth = 4;
      c.beginPath();
      c.arc(CX, CY, r - 40, 0, Math.PI * 2);
      c.stroke();
      c.restore();
      text(c, p.title, CX, CY - 30, 700, 200, "David Libre", { fill: p.color, maxW: 800 });
      line(c, CX - 260, CY + 90, CX + 260, CY + 90, p.accent, 4);
      text(c, p.sub, CX, CY + 170, 400, 70, "David Libre", { fill: p.color, spacing: 14, maxW: 640 });
      star(c, CX, CY - 280, 30, p.accent);
      star(c, CX - 90, CY - 260, 18, p.accent);
      star(c, CX + 90, CY - 260, 18, p.accent);
    },
  },
  {
    id: "corners",
    cat: "vintage",
    name: "פינות מסגרת",
    color: "#3e3029",
    accent: "#a1846a",
    draw(c, p) {
      const t = measure(c, p.title, 500, 240, "Frank Ruhl Libre", 6);
      const s = measure(c, p.sub || " ", 400, 72, "Frank Ruhl Libre", 16);
      const w = Math.max(t.w, s.w) + 260;
      const h = p.sub ? 470 : 380;
      const x = CX - w / 2;
      const y = CY - h / 2 - 10;
      const L = 110;
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 7;
      c.lineCap = "square";
      for (const [ox, oy, dx, dy] of [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x, y + h, 1, -1],
        [x + w, y + h, -1, -1],
      ]) {
        c.beginPath();
        c.moveTo(ox + dx * L, oy);
        c.lineTo(ox, oy);
        c.lineTo(ox, oy + dy * L);
        c.stroke();
      }
      c.restore();
      text(c, p.title, CX, CY - (p.sub ? 70 : 10), 500, 240, "Frank Ruhl Libre", { fill: p.color, spacing: 6 });
      text(c, p.sub, CX, CY + 110, 400, 72, "Frank Ruhl Libre", { fill: p.accent, spacing: 16 });
    },
  },
  {
    id: "double-frame",
    cat: "vintage",
    name: "מסגרת כפולה",
    color: "#4b3b30",
    accent: "#8a6f58",
    draw(c, p) {
      const t = measure(c, p.title, 700, 220, "David Libre", 4);
      const s = measure(c, p.sub || " ", 400, 70, "David Libre", 14);
      const w = Math.max(t.w, s.w) + 240;
      const h = p.sub ? 440 : 350;
      const x = CX - w / 2;
      const y = CY - h / 2 - 10;
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 8;
      c.strokeRect(x, y, w, h);
      c.lineWidth = 3;
      c.strokeRect(x + 26, y + 26, w - 52, h - 52);
      c.restore();
      text(c, p.title, CX, CY - (p.sub ? 60 : 10), 700, 220, "David Libre", { fill: p.color, spacing: 4 });
      text(c, p.sub, CX, CY + 100, 400, 70, "David Libre", { fill: p.accent, spacing: 14 });
    },
  },

  // עלים ולבבות
  {
    id: "leaves",
    cat: "nature",
    name: "ענפי עלים",
    color: "#3f4a3c",
    accent: "#8fa48a",
    draw(c, p) {
      const t = text(c, p.title, CX, CY - 40, 400, 260, "Bellefair", { fill: p.color });
      const half = t.w / 2 + 60;
      leafBranch(c, CX + half, CY - 20, 1, p.accent, 420);
      leafBranch(c, CX - half, CY - 20, -1, p.accent, 420);
      text(c, p.sub, CX, CY + 170, 400, 72, "Heebo", { fill: p.accent, spacing: 22 });
    },
  },
  {
    id: "hearts",
    cat: "nature",
    name: "שורת לבבות",
    color: "#7a4a52",
    accent: "#e4a5b1",
    draw(c, p) {
      text(c, p.title, CX, CY - 60, 500, 280, "Frank Ruhl Libre", { fill: p.color });
      for (let i = -3; i <= 3; i++) heart(c, CX + i * 90, CY + 110, i === 0 ? 70 : 44, p.accent);
      text(c, p.sub, CX, CY + 220, 400, 74, "Heebo", { fill: p.color, spacing: 18 });
    },
  },
  {
    id: "wreath",
    cat: "nature",
    name: "זר עגול",
    color: "#4a4038",
    accent: "#a9b79b",
    draw(c, p) {
      const r = 470;
      c.save();
      c.fillStyle = p.accent;
      for (let i = 0; i < 46; i++) {
        const a = (Math.PI * 2 * i) / 46;
        if (Math.abs(Math.sin(a)) > 0.93 && Math.cos(a) < 0) continue; // small gap at the bottom
        const x = CX + Math.cos(a) * r;
        const y = CY + Math.sin(a) * r;
        c.save();
        c.translate(x, y);
        c.rotate(a + (i % 2 ? 0.6 : -0.6));
        c.beginPath();
        c.ellipse(0, 0, 18, 44, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      c.restore();
      text(c, p.title, CX, CY - 30, 400, 190, "Bellefair", { fill: p.color, maxW: 720 });
      text(c, p.sub, CX, CY + 110, 400, 64, "Heebo", { fill: p.color, spacing: 16, maxW: 600 });
    },
  },

  // תאריכים
  {
    id: "big-date",
    cat: "date",
    name: "תאריך גדול",
    color: "#3a3a3a",
    accent: "#c49a6c",
    draw(c, p) {
      text(c, p.title, CX, CY - 230, 400, 90, "Heebo", { fill: p.accent, spacing: 30 });
      text(c, p.sub, CX, CY + 20, 200, 360, "Heebo", { fill: p.color, spacing: 20 });
    },
  },
  {
    id: "date-badge",
    cat: "date",
    name: "שם ותג תאריך",
    color: "#4a2f26",
    accent: "#d8b4a0",
    draw(c, p) {
      text(c, p.title, CX, CY - 120, 700, 260, "Frank Ruhl Libre", { fill: p.color });
      if (p.sub) {
        const s = measure(c, p.sub, 400, 80, "Heebo", 14);
        const w = s.w + 140;
        c.save();
        c.fillStyle = p.accent;
        roundRect(c, CX - w / 2, CY + 50, w, 140, 70);
        c.fill();
        c.restore();
        text(c, p.sub, CX, CY + 120, 400, 80, "Heebo", { fill: p.color, spacing: 14 });
      }
    },
  },
];

function shade(hex: string, amt: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + (amt < 0 ? v * amt : (255 - v) * amt))));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Bounding box of the non-transparent pixels, or null for an empty canvas. */
function opaqueBounds(c: CanvasRenderingContext2D, w: number, h: number) {
  const data = c.getImageData(0, 0, w, h).data;
  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Draws a style at the given scale and returns a canvas cropped to the caption (+ a small transparent margin). */
function applyCase(s: string | undefined, mode: CaptionParams["letterCase"]) {
  if (!s || !mode || mode === "as") return s;
  return mode === "upper" ? s.toUpperCase() : s.toLowerCase();
}

export function renderCaption(style: CaptionStyle, p0: CaptionParams, scale = 1): HTMLCanvasElement {
  const m = p0.letterCase;
  const p: CaptionParams = { ...p0, title: applyCase(p0.title, m) ?? "", sub: applyCase(p0.sub, m) ?? "", en: applyCase(p0.en, m), poem: applyCase(p0.poem, m) };
  curTitle = p.title;
  curHeHand = (p.heHandFont ?? "").trim();
  curTitleFont = (p.titleFont ?? "").trim();
  curSubFont = (p.subFont ?? "").trim();
  curSub = p.sub;
  curTitleScale = Math.min(2, Math.max(0.4, p.titleScale ?? 1));
  curSubScale = Math.min(2, Math.max(0.4, p.subScale ?? 1));
  const big = document.createElement("canvas");
  big.width = Math.round(W * scale);
  big.height = Math.round(H * scale);
  const c = big.getContext("2d", { willReadFrequently: true })!;
  c.scale(scale, scale);
  style.draw(c, p);
  const b = opaqueBounds(c, big.width, big.height);
  if (!b) return big;
  const pad = Math.round(30 * scale);
  const out = document.createElement("canvas");
  out.width = b.w + pad * 2;
  out.height = b.h + pad * 2;
  out.getContext("2d")!.drawImage(big, b.x, b.y, b.w, b.h, pad, pad, b.w, b.h);
  return out;
}

export function captionFileName(style: CaptionStyle, p: CaptionParams) {
  const base = (p.title || "caption").replace(/[\\/:*?"<>|]+/g, "").trim().slice(0, 40) || "caption";
  return `${base}-${style.id}.png`;
}

// ---------- Hebrew + English combinations from the fonts on this computer ----------
// The fonts installed on the computer can be drawn on the canvas by name. The page finds them
// (Local Font Access in Chrome / Edge, or by probing a list of common fonts in any browser),
// checks which ones have Hebrew letters, and builds combinations of a Hebrew font with an English one.

export type FontEntry = { family: string; he: boolean; en: boolean; script: boolean; local?: boolean };

const SCRIPT_RE = /כתב|יד|yad|ktav|ktiva|script|hand|brush|vibes|callig|signature|allura|dancing|corsiva|vladimir|edwardian|kunstler|pacifico|satisfy|tangerine|ballet|lucida handwriting|mistral|freestyle|french script|parisienne|sacramento|cookie|alex brush|pinyon/i;

/** Fonts that come with the site (Google Fonts loaded on the captions page). */
export const BUILTIN_FONTS: FontEntry[] = [
  ...["Frank Ruhl Libre", "Bellefair", "Heebo", "Rubik", "Suez One", "Secular One", "Amatic SC", "Karantina", "Varela Round", "Fredoka", "David Libre", "Assistant"].map(
    (family) => ({ family, he: true, en: false, script: false }),
  ),
  ...["Great Vibes", "Sacramento", "Playfair Display", "Montserrat", "Dancing Script", "Cinzel", "Allura", "Josefin Sans", "Cormorant Garamond"].map((family) => ({
    family,
    he: false,
    en: true,
    script: SCRIPT_RE.test(family),
  })),
];

/** Common Windows / Mac fonts probed when the browser cannot list the computer's fonts. */
export const COMMON_LOCAL_FONTS = [
  "David", "Miriam", "Miriam Fixed", "Gisha", "Narkisim", "FrankRuehl", "Levenim MT", "Aharoni", "Guttman Yad-Brush", "Guttman Vilna",
  "Guttman Hatzvi", "Guttman Keren", "Guttman Kav", "Guttman Stam", "Tahoma", "Arial", "Arial Hebrew", "Segoe UI", "Times New Roman", "Courier New",
  "Ploni", "Ploni Yad", "Fb Reforma", "Fb Spacer", "Almoni", "Simona", "Gveret Levin", "Noto Sans Hebrew", "Noto Serif Hebrew", "Raanana", "Corsiva Hebrew",
  "Georgia", "Garamond", "Book Antiqua", "Palatino Linotype", "Cambria", "Calibri", "Century Gothic", "Gill Sans MT", "Futura", "Didot", "Baskerville",
  "Bodoni MT", "Copperplate Gothic Light", "Trajan Pro", "Optima", "Avenir", "Helvetica Neue", "Segoe Script", "Segoe Print", "Brush Script MT",
  "Lucida Handwriting", "Lucida Calligraphy", "Monotype Corsiva", "Edwardian Script ITC", "Vladimir Script", "French Script MT", "Kunstler Script",
  "Freestyle Script", "Mistral", "Script MT Bold", "Palace Script MT", "Snell Roundhand", "Zapfino", "Apple Chancery", "Bradley Hand", "Savoye LET",
  "Ink Free", "Gabriola", "Harrington", "Viner Hand ITC", "Pristina", "Papyrus", "Bauhaus 93", "Broadway", "Castellar", "Elephant", "Algerian",
];

let probeCanvas: HTMLCanvasElement | null = null;
function probeWidth(stack: string, sample: string) {
  probeCanvas ??= document.createElement("canvas");
  const c = probeCanvas.getContext("2d")!;
  c.font = `72px ${stack}`;
  return c.measureText(sample).width;
}

/** Whether a font is installed, and whether it really has Hebrew / Latin letters (not a fallback). */
export function detectFont(family: string): FontEntry | null {
  const f = `'${family.replace(/['"\\]/g, "")}'`;
  const he = "אבגדהוזחטשלוםכסלו";
  const en = "Welcome Baby mmwwlli 0123";
  const differs = (sample: string) =>
    ["monospace", "serif", "sans-serif"].some((fb) => Math.abs(probeWidth(`${f}, ${fb}`, sample) - probeWidth(fb, sample)) > 0.5);
  const hasEn = differs(en);
  const hasHe = differs(he);
  if (!hasEn && !hasHe) return null;
  return { family, he: hasHe, en: hasEn, script: SCRIPT_RE.test(family), local: true };
}

/** Lists the fonts installed on this computer. Chrome / Edge ask for permission; other browsers probe a common list. */
export async function scanComputerFonts(): Promise<{ fonts: FontEntry[]; method: "local-access" | "probe" }> {
  const names = new Set<string>();
  let method: "local-access" | "probe" = "probe";
  const q = (window as unknown as { queryLocalFonts?: () => Promise<Array<{ family: string }>> }).queryLocalFonts;
  if (q) {
    try {
      const list = await q();
      for (const f of list) if (f.family) names.add(f.family);
      if (names.size) method = "local-access";
    } catch {
      // permission refused: fall back to probing
    }
  }
  if (!names.size) COMMON_LOCAL_FONTS.forEach((n) => names.add(n));
  const builtin = new Set(BUILTIN_FONTS.map((f) => f.family.toLowerCase()));
  const out: FontEntry[] = [];
  for (const n of [...names].slice(0, 600)) {
    if (builtin.has(n.toLowerCase()) || /emoji|symbol|wingding|webding|marlett|dingbat|ext-?b|mdl2|holomdl|icons?$|courier|mono|consol|fixed|terminal|ocr/i.test(n)) continue;
    const d = detectFont(n);
    if (d) out.push(d);
  }
  return { fonts: out.sort((a, b) => a.family.localeCompare(b.family)), method };
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMBO_PALETTES: Array<[string, string]> = [
  ["#3e3029", "#b89a7a"],
  ["#2f3e46", "#c98e8e"],
  ["#4a2f26", "#d8b260"],
  ["#3f4a3c", "#8fa48a"],
  ["#5b4a6b", "#d9a7b8"],
  ["#2b2b2b", "#a18266"],
  ["#6b4f3f", "#e4a5b1"],
  ["#344055", "#b7a28a"],
];

type ComboFonts = { he: string; heAlt: string; en: string };
type Layout = { name: string; wantsScript: boolean; draw: (c: CanvasRenderingContext2D, p: CaptionParams, f: ComboFonts) => void };

const enOf = (p: CaptionParams) => (p.en ?? "").trim();

const COMBO_LAYOUTS: Layout[] = [
  {
    name: "אנגלית מעל",
    wantsScript: true,
    draw(c, p, f) {
      text(c, enOf(p), CX, CY - 190, 400, 240, f.en, { fill: p.accent });
      text(c, p.title, CX, CY + 20, 700, 210, f.he, { fill: p.color });
      text(c, p.sub, CX, CY + 175, 400, 68, f.heAlt, { fill: p.accent, spacing: 18 });
    },
  },
  {
    name: "עברית גדולה",
    wantsScript: false,
    draw(c, p, f) {
      text(c, p.title, CX, CY - 80, 700, 270, f.he, { fill: p.color });
      const en = enOf(p).toUpperCase();
      const m = measure(c, en || " ", 400, 70, f.en, 30);
      if (en) {
        line(c, CX - m.w / 2 - 260, CY + 100, CX - m.w / 2 - 50, CY + 100, p.accent, 4);
        line(c, CX + m.w / 2 + 50, CY + 100, CX + m.w / 2 + 260, CY + 100, p.accent, 4);
        text(c, en, CX, CY + 100, 400, 70, f.en, { fill: p.accent, spacing: 30, maxW: 2200 });
      }
      text(c, p.sub, CX, CY + 210, 400, 62, f.heAlt, { fill: p.color, spacing: 14 });
    },
  },
  {
    name: "כתב ברקע",
    wantsScript: true,
    draw(c, p, f) {
      text(c, enOf(p), CX, CY - 30, 400, 360, f.en, { fill: p.accent, alpha: 0.3 });
      text(c, p.title, CX, CY - 30, 700, 230, f.he, { fill: p.color });
      text(c, p.sub, CX, CY + 170, 400, 70, f.heAlt, { fill: p.color, spacing: 16 });
    },
  },
  {
    name: "מסגרת",
    wantsScript: false,
    draw(c, p, f) {
      const t = measure(c, p.title, 700, 220, f.he);
      const e = measure(c, enOf(p) || " ", 400, 80, f.en, 10);
      const w = Math.max(t.w, e.w) + 260;
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 6;
      c.strokeRect(CX - w / 2, CY - 250, w, 520);
      c.restore();
      text(c, p.title, CX, CY - 100, 700, 220, f.he, { fill: p.color });
      diamond(c, CX, CY + 30, 14, p.accent);
      line(c, CX - 220, CY + 30, CX - 40, CY + 30, p.accent, 3);
      line(c, CX + 40, CY + 30, CX + 220, CY + 30, p.accent, 3);
      text(c, enOf(p), CX, CY + 130, 400, 80, f.en, { fill: p.accent, spacing: 10 });
      text(c, p.sub, CX, CY + 215, 400, 52, f.heAlt, { fill: p.color, spacing: 14 });
    },
  },
  {
    name: "כתב יד מתחת",
    wantsScript: true,
    draw(c, p, f) {
      text(c, p.title, CX, CY - 90, 400, 250, f.he, { fill: p.color });
      text(c, enOf(p), CX + 60, CY + 90, 400, 200, f.en, { fill: p.accent, rotate: -0.06 });
      text(c, p.sub, CX, CY + 240, 400, 60, f.heAlt, { fill: p.color, spacing: 16 });
    },
  },
  {
    name: "שני גופנים עבריים",
    wantsScript: false,
    draw(c, p, f) {
      text(c, enOf(p).toUpperCase(), CX, CY - 220, 400, 60, f.en, { fill: p.accent, spacing: 36, maxW: 2200 });
      text(c, p.title, CX, CY - 40, 700, 270, f.he, { fill: p.color });
      text(c, p.sub, CX, CY + 160, 400, 110, f.heAlt, { fill: p.accent });
    },
  },
];

/** Builds Hebrew + English combination styles from the available fonts. Same seed = same combinations. */
export function buildComboStyles(fonts: FontEntry[], seed: number, count = 24): CaptionStyle[] {
  const he = fonts.filter((f) => f.he);
  const en = fonts.filter((f) => f.en && !f.he);
  const enAll = en.length ? en : fonts.filter((f) => f.en);
  const scripts = enAll.filter((f) => f.script);
  if (!he.length || !enAll.length) return [];
  const r = rng(seed);
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)];
  // Prefer the computer's own fonts when there are any, so the combinations really use them.
  const preferLocal = (arr: FontEntry[]) => {
    const local = arr.filter((f) => f.local);
    return local.length && r() < 0.75 ? local : arr;
  };
  const out: CaptionStyle[] = [];
  const used = new Set<string>();
  for (let i = 0; out.length < count && i < count * 4; i++) {
    const layout = COMBO_LAYOUTS[i % COMBO_LAYOUTS.length];
    const heF = pick(preferLocal(he)).family;
    const heAltPool = he.filter((f) => f.family !== heF);
    const heAlt = heAltPool.length && layout.name === "שני גופנים עבריים" ? pick(heAltPool).family : heAltPool.length && r() < 0.5 ? pick(heAltPool).family : heF;
    const enPool = layout.wantsScript && scripts.length ? scripts : enAll;
    const enF = pick(preferLocal(enPool)).family;
    const key = `${layout.name}|${heF}|${enF}`;
    if (used.has(key)) continue;
    used.add(key);
    const [color, accent] = COMBO_PALETTES[Math.floor(r() * COMBO_PALETTES.length)];
    const fontsUsed: ComboFonts = { he: heF, heAlt, en: enF };
    out.push({
      id: `combo-${seed}-${out.length}`,
      cat: "combos",
      name: `${enF} + ${heF}`,
      color,
      accent,
      draw: (c, p) => layout.draw(c, p, fontsUsed),
    });
  }
  return out;
}

// ---------- shapes: natural leaves, hearts, circles, text on a circular path ----------

/** One natural leaf: pointed tip, soft gradient, midrib and side veins. Angle 0 = pointing right. */
function naturalLeaf(c: CanvasRenderingContext2D, x: number, y: number, len: number, angle: number, color: string, alpha = 1) {
  const w = len * 0.42;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.globalAlpha *= alpha;
  const g = c.createLinearGradient(0, -w / 2, 0, w / 2);
  g.addColorStop(0, shade(color, 0.25));
  g.addColorStop(1, shade(color, -0.25));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(len * 0.25, -w * 0.75, len * 0.7, -w * 0.6, len, 0);
  c.bezierCurveTo(len * 0.7, w * 0.6, len * 0.25, w * 0.75, 0, 0);
  c.fill();
  c.strokeStyle = shade(color, 0.45);
  c.lineCap = "round";
  c.lineWidth = Math.max(1.5, len * 0.025);
  c.beginPath();
  c.moveTo(len * 0.04, 0);
  c.quadraticCurveTo(len * 0.5, -w * 0.06, len * 0.94, 0);
  c.stroke();
  c.lineWidth = Math.max(1, len * 0.014);
  for (let i = 1; i <= 4; i++) {
    const t = i / 5.5;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(len * t, 0);
      c.quadraticCurveTo(len * (t + 0.08), side * w * 0.18, len * (t + 0.16), side * w * 0.3);
      c.stroke();
    }
  }
  c.restore();
}

/** A curved stem with natural leaves on both sides, getting smaller toward the tip. dir 1 = grows right. */
function naturalBranch(c: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, color: string, len = 560, bend = -0.18, alpha = 1) {
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  c.globalAlpha *= alpha;
  const cy = len * bend;
  const pt = (t: number) => ({ x: len * t, y: 2 * (1 - t) * t * cy });
  c.strokeStyle = shade(color, -0.2);
  c.lineWidth = 6;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(len / 2, cy, len, 0);
  c.stroke();
  const n = 6;
  for (let i = 0; i < n; i++) {
    const t = 0.12 + (i / n) * 0.82;
    const p = pt(t);
    const size = 150 - i * 14;
    naturalLeaf(c, p.x, p.y, size, -0.75 - i * 0.04, color);
    naturalLeaf(c, p.x + 18, p.y, size * 0.92, 0.65 + i * 0.04, color);
  }
  naturalLeaf(c, len - 10, 0, 120, 0.05, color);
  c.restore();
}

function heartPath(c: CanvasRenderingContext2D, cx: number, cy: number, w: number) {
  const s = w / 2;
  c.beginPath();
  c.moveTo(cx, cy + s * 0.95);
  c.bezierCurveTo(cx - s * 1.45, cy + s * 0.05, cx - s * 0.95, cy - s * 1.2, cx, cy - s * 0.42);
  c.bezierCurveTo(cx + s * 0.95, cy - s * 1.2, cx + s * 1.45, cy + s * 0.05, cx, cy + s * 0.95);
  c.closePath();
}

/** Text along a circle: on the top arc (reads left to right over the top) or the bottom arc (upright, under). */
function arcText(c: CanvasRenderingContext2D, s: string, cx: number, cy: number, r: number, top: boolean, weight: number | string, size: number, family: string, fill: string, spacing = 8) {
  if (!s) return;
  family = famFor(s, family);
  size = scaled(s, size);
  const rtl = /[֐-׿]/.test(s);
  // Visual order left to right: Hebrew is drawn reversed so it still reads right to left.
  // Visual order: in Hebrew text the runs go right to left and Hebrew letters are reversed,
  // but numbers / English inside it keep their own left-to-right order (18.08.2026 stays readable).
  const chars = rtl
    ? (s.match(/[0-9A-Za-z.:/]+|[^0-9A-Za-z.:/]+/g) ?? [])
        .reverse()
        .flatMap((run) => (/^[0-9A-Za-z.:/]+$/.test(run) ? Array.from(run) : Array.from(run).reverse()))
    : Array.from(s);
  c.save();
  c.font = font(weight, size, family);
  setSpacing(c, 0);
  c.fillStyle = fill;
  c.textAlign = "center";
  c.textBaseline = "middle";
  const widths = chars.map((ch) => c.measureText(ch).width + spacing);
  let total = widths.reduce((a, b) => a + b, 0);
  const maxAngle = Math.PI * 0.95;
  let scale = 1;
  if (total / r > maxAngle) {
    scale = (maxAngle * r) / total;
    c.font = font(weight, size * scale, family);
    for (let i = 0; i < chars.length; i++) widths[i] = c.measureText(chars[i]).width + spacing * scale;
    total = widths.reduce((a, b) => a + b, 0);
  }
  let a = top ? -Math.PI / 2 - total / r / 2 : Math.PI / 2 + total / r / 2;
  chars.forEach((ch, i) => {
    const step = widths[i] / r;
    const mid = top ? a + step / 2 : a - step / 2;
    c.save();
    c.translate(cx + r * Math.cos(mid), cy + r * Math.sin(mid));
    c.rotate(top ? mid + Math.PI / 2 : mid - Math.PI / 2);
    c.fillText(ch, 0, 0);
    c.restore();
    a = top ? a + step : a - step;
  });
  c.restore();
}

const SHAPE_STYLES: CaptionStyle[] = [
  // עלים ולבבות בצורות
  {
    id: "natural-branches",
    cat: "leafheart",
    name: "ענפים טבעיים",
    color: "#3f4a3c",
    accent: "#7f9a6e",
    draw(c, p) {
      const t = text(c, p.title, CX, CY - 40, 400, 240, "Bellefair", { fill: p.color, maxW: 1700 });
      const half = t.w / 2 + 50;
      naturalBranch(c, CX + half, CY - 30, 1, p.accent, 480);
      naturalBranch(c, CX - half, CY - 30, -1, p.accent, 480);
      text(c, p.sub, CX, CY + 150, 400, 70, "Heebo", { fill: p.color, spacing: 18 });
    },
  },
  {
    id: "leaf-arch",
    cat: "leafheart",
    name: "קשת עלים מתחת",
    color: "#4a4038",
    accent: "#8aa27a",
    draw(c, p) {
      text(c, p.title, CX, CY - 120, 700, 250, "Frank Ruhl Libre", { fill: p.color });
      naturalBranch(c, CX - 30, CY + 70, 1, p.accent, 560, 0.22);
      naturalBranch(c, CX + 30, CY + 70, -1, p.accent, 560, 0.22);
      text(c, p.sub, CX, CY + 230, 400, 66, "Heebo", { fill: p.color, spacing: 18 });
    },
  },
  {
    id: "leaf-soft",
    cat: "leafheart",
    name: "עלים שקופים ברקע",
    color: "#3e3029",
    accent: "#9db08c",
    draw(c, p) {
      naturalBranch(c, CX - 520, CY + 40, 1, p.accent, 520, -0.3, 0.35);
      naturalBranch(c, CX + 520, CY - 60, -1, p.accent, 520, 0.3, 0.35);
      text(c, p.title, CX, CY - 40, 700, 260, "Frank Ruhl Libre", { fill: p.color });
      text(c, p.sub, CX, CY + 150, 400, 70, "Bellefair", { fill: p.color, spacing: 16 });
    },
  },
  {
    id: "heart-outline",
    cat: "leafheart",
    name: "לב קו דק",
    color: "#7a4a52",
    accent: "#d48b9b",
    draw(c, p) {
      c.save();
      heartPath(c, CX, CY, 1150);
      c.strokeStyle = p.accent;
      c.lineWidth = 9;
      c.stroke();
      c.restore();
      text(c, p.title, CX, CY - 60, 700, 170, "Frank Ruhl Libre", { fill: p.color, maxW: 760 });
      text(c, p.sub, CX, CY + 80, 400, 60, "Heebo", { fill: p.color, spacing: 12, maxW: 600 });
    },
  },
  {
    id: "heart-solid",
    cat: "leafheart",
    name: "לב מלא (לא שקוף)",
    color: "#ffffff",
    accent: "#e8a2b0",
    draw(c, p) {
      c.save();
      heartPath(c, CX, CY, 1150);
      const g = c.createLinearGradient(0, CY - 500, 0, CY + 550);
      g.addColorStop(0, shade(p.accent, 0.2));
      g.addColorStop(1, shade(p.accent, -0.12));
      c.fillStyle = g;
      c.shadowColor = "rgba(0,0,0,0.15)";
      c.shadowBlur = 30;
      c.shadowOffsetY = 14;
      c.fill();
      c.restore();
      text(c, p.title, CX, CY - 60, 700, 170, "Rubik", { fill: p.color, maxW: 760 });
      text(c, p.sub, CX, CY + 80, 400, 62, "Rubik", { fill: p.color, spacing: 10, maxW: 600 });
    },
  },
  {
    id: "heart-glass",
    cat: "leafheart",
    name: "לב חצי שקוף",
    color: "#5a3a42",
    accent: "#e8a2b0",
    draw(c, p) {
      c.save();
      heartPath(c, CX, CY, 1150);
      c.globalAlpha = 0.35;
      c.fillStyle = p.accent;
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = p.accent;
      c.lineWidth = 5;
      c.stroke();
      c.restore();
      text(c, p.title, CX, CY - 60, 700, 170, "Bellefair", { fill: p.color, maxW: 760 });
      text(c, p.sub, CX, CY + 80, 400, 62, "Heebo", { fill: p.color, spacing: 12, maxW: 600 });
    },
  },
  {
    id: "heart-double",
    cat: "leafheart",
    name: "לב כפול מצויר",
    color: "#4a3a33",
    accent: "#c98e8e",
    draw(c, p) {
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 7;
      c.lineJoin = "round";
      heartPath(c, CX - 10, CY + 6, 1150);
      c.stroke();
      c.lineWidth = 4;
      c.translate(CX, CY);
      c.rotate(0.03);
      heartPath(c, 14, -4, 1110);
      c.stroke();
      c.restore();
      text(c, p.title, CX, CY - 60, 700, 190, "Amatic SC", { fill: p.color, maxW: 760, spacing: 4 });
      text(c, p.sub, CX, CY + 90, 700, 80, "Amatic SC", { fill: p.accent, maxW: 600 });
    },
  },
  {
    id: "heart-leaves",
    cat: "leafheart",
    name: "לב של עלים",
    color: "#3f4a3c",
    accent: "#86a074",
    draw(c, p) {
      // leaves following the heart outline, both halves
      const s = 575;
      const pts = 40;
      for (let i = 0; i < pts; i++) {
        const t = i / pts;
        const a = t * Math.PI * 2;
        const x = 16 * Math.sin(a) ** 3;
        const y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
        const nx = CX + (x / 17) * s;
        const ny = CY - 40 + (y / 17) * s;
        const tx = 48 * Math.sin(a) ** 2 * Math.cos(a);
        const ty = 13 * Math.sin(a) - 10 * Math.sin(2 * a) - 6 * Math.sin(3 * a) - 4 * Math.sin(4 * a);
        const ang = Math.atan2(ty, tx);
        naturalLeaf(c, nx, ny, 125, ang + (i % 2 ? 0.55 : -0.55), p.accent);
      }
      text(c, p.title, CX, CY - 80, 700, 160, "Frank Ruhl Libre", { fill: p.color, maxW: 720 });
      text(c, p.sub, CX, CY + 60, 400, 58, "Heebo", { fill: p.color, spacing: 12, maxW: 560 });
    },
  },
  {
    id: "hearts-scatter",
    cat: "leafheart",
    name: "לבבות מפוזרים",
    color: "#6b4f5a",
    accent: "#eab0bd",
    draw(c, p) {
      const t = text(c, p.title, CX, CY - 40, 700, 250, "Frank Ruhl Libre", { fill: p.color });
      const half = t.w / 2;
      const spots: Array<[number, number, number, number]> = [
        [-half - 120, -130, 90, 1],
        [-half - 40, 60, 55, 0.6],
        [-half - 210, 20, 40, 0.45],
        [half + 120, -110, 80, 0.9],
        [half + 200, 40, 50, 0.5],
        [half + 60, 90, 36, 0.4],
      ];
      for (const [dx, dy, w, al] of spots) {
        c.save();
        c.globalAlpha = al;
        heartPath(c, CX + dx, CY + dy, w * 1.6);
        c.fillStyle = p.accent;
        c.fill();
        c.restore();
      }
      text(c, p.sub, CX, CY + 150, 400, 70, "Heebo", { fill: p.color, spacing: 18 });
    },
  },

  // עיגולים וכיתוב מעגלי
  {
    id: "circle-solid",
    cat: "circle",
    name: "עיגול מלא (לא שקוף)",
    color: "#ffffff",
    accent: "#a18266",
    draw(c, p) {
      c.save();
      c.fillStyle = p.accent;
      c.shadowColor = "rgba(0,0,0,0.15)";
      c.shadowBlur = 24;
      c.shadowOffsetY = 10;
      c.beginPath();
      c.arc(CX, CY, 500, 0, Math.PI * 2);
      c.fill();
      c.restore();
      text(c, p.title, CX, CY - 40, 700, 190, "Frank Ruhl Libre", { fill: p.color, maxW: 800 });
      text(c, p.sub, CX, CY + 110, 400, 66, "Heebo", { fill: p.color, spacing: 14, maxW: 640 });
    },
  },
  {
    id: "circle-glass",
    cat: "circle",
    name: "עיגול חצי שקוף",
    color: "#3e3029",
    accent: "#d8b4a0",
    draw(c, p) {
      c.save();
      c.globalAlpha = 0.4;
      c.fillStyle = p.accent;
      c.beginPath();
      c.arc(CX, CY, 500, 0, Math.PI * 2);
      c.fill();
      c.restore();
      text(c, p.title, CX, CY - 40, 700, 190, "Bellefair", { fill: p.color, maxW: 800 });
      text(c, p.sub, CX, CY + 110, 400, 66, "Heebo", { fill: p.color, spacing: 14, maxW: 640 });
    },
  },
  {
    id: "circle-line",
    cat: "circle",
    name: "עיגול קו דק",
    color: "#3e3029",
    accent: "#b89a7a",
    draw(c, p) {
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 6;
      c.beginPath();
      c.arc(CX, CY, 500, 0, Math.PI * 2);
      c.stroke();
      c.restore();
      text(c, p.title, CX, CY - 40, 300, 190, "Frank Ruhl Libre", { fill: p.color, maxW: 800 });
      line(c, CX - 160, CY + 60, CX + 160, CY + 60, p.accent, 3);
      text(c, p.sub, CX, CY + 130, 400, 60, "Heebo", { fill: p.color, spacing: 16, maxW: 640 });
    },
  },
  {
    id: "circle-path",
    cat: "circle",
    name: "כיתוב על מסלול עגול",
    color: "#4a2f26",
    accent: "#c49a6c",
    draw(c, p) {
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 5;
      c.beginPath();
      c.arc(CX, CY, 360, 0, Math.PI * 2);
      c.stroke();
      c.restore();
      arcText(c, p.title, CX, CY, 450, true, 700, 120, "Frank Ruhl Libre", p.color, 6);
      arcText(c, p.sub, CX, CY, 450, false, 400, 80, "Heebo", p.accent, 14);
      heart(c, CX, CY + 10, 200, p.accent);
    },
  },
  {
    id: "circle-path-solid",
    cat: "circle",
    name: "חותמת מסלול מלאה",
    color: "#ffffff",
    accent: "#7f9a6e",
    draw(c, p) {
      c.save();
      c.fillStyle = p.accent;
      c.beginPath();
      c.arc(CX, CY, 560, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = p.color;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(CX, CY, 340, 0, Math.PI * 2);
      c.stroke();
      c.restore();
      arcText(c, p.title, CX, CY, 440, true, 700, 110, "Rubik", p.color, 10);
      arcText(c, p.sub, CX, CY, 440, false, 400, 76, "Rubik", p.color, 16);
      star(c, CX - 470, CY, 22, p.color);
      star(c, CX + 470, CY, 22, p.color);
      heart(c, CX, CY + 10, 180, p.color);
    },
  },
  {
    id: "circle-path-leaves",
    cat: "circle",
    name: "מסלול עגול עם עלים",
    color: "#3f4a3c",
    accent: "#86a074",
    draw(c, p) {
      for (let i = 0; i < 14; i++) {
        const a = Math.PI * 0.12 + (i / 13) * Math.PI * 0.76; // lower half
        naturalLeaf(c, CX + Math.cos(a) * 330, CY + Math.sin(a) * 330, 95, a + Math.PI / 2 + (i % 2 ? 0.45 : -0.45), p.accent);
      }
      arcText(c, p.title, CX, CY, 420, true, 700, 120, "Bellefair", p.color, 6);
      text(c, p.sub, CX, CY + 10, 400, 80, "Heebo", { fill: p.color, spacing: 12, maxW: 520 });
    },
  },
  {
    id: "circle-inside-ring",
    cat: "circle",
    name: "כיתוב בתוך עיגול כפול",
    color: "#5b4a6b",
    accent: "#d9a7b8",
    draw(c, p) {
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 10;
      c.beginPath();
      c.arc(CX, CY, 520, 0, Math.PI * 2);
      c.stroke();
      c.lineWidth = 3;
      c.setLineDash([4, 18]);
      c.lineCap = "round";
      c.beginPath();
      c.arc(CX, CY, 470, 0, Math.PI * 2);
      c.stroke();
      c.restore();
      text(c, p.title, CX, CY - 50, 400, 200, "Amatic SC", { fill: p.color, maxW: 780, spacing: 4 });
      text(c, p.sub, CX, CY + 100, 700, 90, "Amatic SC", { fill: p.accent, maxW: 640 });
    },
  },
];

CAPTION_STYLES.push(...SHAPE_STYLES);

// ---------- birth details (פרטי לידה) ----------
// Reference (owner's example, 2026-12-02): a script name ("Ilay") with two small sprigs on its sides,
// the date in small letters under it, a horizontal line, then three columns split by thin vertical
// lines, each with a line icon on top and a value under it: clock = time (07:45), weight bag with "kg"
// = weight (3.220), map pin = place (תל השומר). Light cream on a taupe photo background.

function hasHe(s: string) {
  return /[֐-׿]/.test(s);
}
/** Name font: a script font for English names, an elegant Hebrew font for Hebrew names. */
function nameFont(s: string, script = "Allura") {
  return hasHe(s) ? { family: "Frank Ruhl Libre", weight: 300 as number | string } : { family: script, weight: 400 as number | string };
}

function sprig(c: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, color: string, size = 110) {
  c.save();
  c.translate(x, y);
  c.scale(dir * (size / 110), size / 110);
  c.strokeStyle = color;
  c.lineWidth = 4;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(110, 0);
  c.stroke();
  for (const [px, up] of [[30, 1], [55, -1], [78, 1], [96, -1]] as const) {
    c.beginPath();
    c.moveTo(px, 0);
    c.quadraticCurveTo(px + 10, up * -16, px + 22, up * -24);
    c.stroke();
    c.beginPath();
    c.moveTo(px - 2, 0);
    c.quadraticCurveTo(px + 6, up * 14, px + 18, up * 20);
    c.stroke();
  }
  c.restore();
}

/** Small sprig like the owner's example: thin stem, outline almond leaves in pairs pointing outward, one at the tip. dir 1 = grows right. */
function leafSprig(c: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, color: string, size = 150) {
  const k = size / 150;
  c.save();
  c.translate(x, y);
  c.scale(dir * k, k);
  c.strokeStyle = color;
  c.lineWidth = 6.5;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(75, -4, 150, -10);
  c.stroke();
  const leaf = (bx: number, by: number, ang: number, len: number) => {
    c.save();
    c.translate(bx, by);
    c.rotate(ang);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.5, -len * 0.38, len, 0);
    c.quadraticCurveTo(len * 0.5, len * 0.38, 0, 0);
    c.stroke();
    c.restore();
  };
  for (const [bx, len] of [[34, 48], [74, 44], [112, 38]] as const) {
    const by = -bx * 0.06;
    leaf(bx, by, -0.8, len);
    leaf(bx, by, 0.8, len);
  }
  leaf(148, -10, -0.08, 40);
  c.restore();
}

/** Sprig with round berries on short curved twigs, like the owner's photographed sprig (Tamar example). dir 1 = grows right. */
function berrySprig(c: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, color: string, size = 150) {
  const k = size / 150;
  c.save();
  c.translate(x, y);
  c.scale(dir * k, k);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 3.6;
  c.lineCap = "round";
  // main stem: a soft curve rising slightly toward the tip
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(50, 2, 100, -6, 150, -22);
  c.stroke();
  const stemY = (t: number) => -22 * t * t;
  // alternating twigs, each curling forward and ending in a round berry
  const twigs: Array<[number, number, number]> = [
    [34, -1, 30], [58, 1, 28], [84, -1, 32], [108, 1, 26], [128, -1, 24],
  ];
  for (const [bx, side, len] of twigs) {
    const by = stemY(bx / 150);
    const ex = bx + len * 0.7;
    const ey = by + side * -len * 0.75;
    c.beginPath();
    c.moveTo(bx, by);
    c.quadraticCurveTo(bx + len * 0.05, by + side * -len * 0.6, ex, ey);
    c.stroke();
    c.beginPath();
    c.ellipse(ex + 2, ey + side * -1.5, 7.5, 7, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.beginPath();
  c.ellipse(156, -25, 8.5, 8, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** Symmetric ornament: two berry sprigs growing out of a small centre (the "משה דניאל" example). */
function berryOrnament(c: CanvasRenderingContext2D, x: number, y: number, color: string, size = 160) {
  berrySprig(c, x + 8, y, 1, color, size);
  berrySprig(c, x - 8, y, -1, color, size);
  c.save();
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, size * 0.05, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** One daisy: white petals, yellow centre. */
function daisy(c: CanvasRenderingContext2D, x: number, y: number, r: number, tilt = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  c.scale(1, 0.8);
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    c.save();
    c.rotate(a);
    c.fillStyle = "#ffffff";
    c.strokeStyle = "rgba(120,120,110,0.35)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.ellipse(r * 0.58, 0, r * 0.46, r * 0.13, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
  }
  const g = c.createRadialGradient(-r * 0.05, -r * 0.05, 1, 0, 0, r * 0.26);
  g.addColorStop(0, "#f8d75a");
  g.addColorStop(1, "#d9a521");
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, r * 0.24, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** A curved green stem with daisies and a few leaves; dir 1 = grows to the right. */
function daisyBranch(c: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, len = 900) {
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  c.strokeStyle = "#7f9a5e";
  c.lineWidth = 7;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(len * 0.5, -len * 0.18, len, -len * 0.05);
  c.stroke();
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(len * 0.45, -len * 0.11);
  c.quadraticCurveTo(len * 0.52, -len * 0.25, len * 0.56, -len * 0.3);
  c.stroke();
  c.beginPath();
  c.moveTo(len * 0.3, -len * 0.07);
  c.quadraticCurveTo(len * 0.3, len * 0.02, len * 0.26, len * 0.08);
  c.stroke();
  naturalLeaf(c, len * 0.62, -len * 0.12, 90, 0.9, "#8aa36a");
  naturalLeaf(c, len * 0.2, -len * 0.04, 70, -0.9, "#8aa36a");
  daisy(c, len, -len * 0.05, 150, 0.1);
  daisy(c, len * 0.56, -len * 0.3, 105, -0.2);
  daisy(c, len * 0.26, len * 0.08, 85, 0.3);
  c.restore();
}

/** Lavender sprig: two crossing stems with small leaves and dotted buds at the top. */
function lavender(c: CanvasRenderingContext2D, x: number, y: number, color: string, h = 300) {
  c.save();
  c.translate(x, y);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 3;
  c.lineCap = "round";
  for (const [dx, lean] of [[-20, -0.12], [20, 0.1]] as const) {
    c.save();
    c.rotate(lean);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(dx * 0.3, -h * 0.5, dx, -h);
    c.stroke();
    for (let i = 0; i < 9; i++) {
      const t = 0.72 + i * 0.035;
      const bx = dx * t + (i % 2 ? 7 : -7);
      const by = -h * t;
      c.beginPath();
      c.arc(bx, by, 5.5, 0, Math.PI * 2);
      c.fill();
    }
    for (const [t, side] of [[0.35, -1], [0.5, 1], [0.6, -1]] as const) {
      c.beginPath();
      c.moveTo(dx * t, -h * t);
      c.quadraticCurveTo(dx * t + side * 26, -h * t - 10, dx * t + side * 38, -h * t - 34);
      c.stroke();
    }
    c.restore();
  }
  c.restore();
}

type BirthIcon = "time" | "weight" | "place";
function birthIcon(c: CanvasRenderingContext2D, kind: BirthIcon, x: number, y: number, s: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(s / 100, s / 100);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 6;
  c.lineCap = "round";
  c.lineJoin = "round";
  if (kind === "time") {
    c.beginPath();
    c.arc(0, 0, 40, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -24);
    c.moveTo(0, 0);
    c.lineTo(17, 9);
    c.stroke();
  } else if (kind === "weight") {
    c.beginPath();
    c.arc(0, -36, 9, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.moveTo(-24, -26);
    c.lineTo(24, -26);
    c.lineTo(36, 42);
    c.lineTo(-36, 42);
    c.closePath();
    c.stroke();
    c.font = "700 26px 'Heebo', sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("kg", 0, 12);
  } else {
    c.beginPath();
    c.moveTo(0, 46);
    c.bezierCurveTo(-14, 26, -34, 4, -34, -14);
    c.arc(0, -14, 34, Math.PI, 0);
    c.bezierCurveTo(34, 4, 14, 26, 0, 46);
    c.closePath();
    c.stroke();
    c.beginPath();
    c.arc(0, -14, 11, 0, Math.PI * 2);
    c.stroke();
  }
  c.restore();
}

const HE_ONES = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
const HE_TENS = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
const HE_HUNDREDS = ["", "ק", "ר", "ש", "ת", "תק", "תר", "תש", "תת", "תתק"];
function gematria(n: number) {
  let rest = Math.floor(n);
  if (!(rest > 0)) return "";
  let out = HE_HUNDREDS[Math.floor(rest / 100)] ?? "";
  rest %= 100;
  if (rest === 15) out += "טו";
  else if (rest === 16) out += "טז";
  else out += HE_TENS[Math.floor(rest / 10)] + HE_ONES[rest % 10];
  return out.length === 1 ? `${out}׳` : `${out.slice(0, -1)}״${out.slice(-1)}`;
}

/** "2026-08-18" -> "ה׳ באלול תשפ״ו" (Hebrew date in letters, year without thousands). Empty when it cannot be computed. */
export function captionHebrewDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? "").trim());
  if (!m) return "";
  try {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
    const parts = new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric" }).formatToParts(d);
    const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
    const day = Number(get("day"));
    const year = Number(get("year"));
    let month = get("month");
    if (!day || !year || !month) return "";
    if (month === "חשון") month = "חשוון";
    if (month === "סיון") month = "סיוון";
    return `${gematria(day)} ב${month} ${gematria(year % 1000)}`;
  } catch {
    return "";
  }
}

/** "2026-08-18" -> "18.08.2026" */
function gregorianDots(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso ?? "").trim());
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}

/** The date line of the birth styles: Hebrew date · Gregorian date when a birth date was chosen, else the line under the title. */
function birthDateLine(p: CaptionParams) {
  const iso = (p.birthDate ?? "").trim();
  if (!iso) return p.sub;
  const he = captionHebrewDate(iso);
  const g = gregorianDots(iso);
  return [he, g].filter(Boolean).join("  ·  ");
}

function birthItems(p: CaptionParams): Array<{ icon: BirthIcon; value: string }> {
  return [
    // Same order as the reference: place on the right, weight in the middle, time on the left.
    { icon: "place" as const, value: (p.birthPlace ?? "").trim() },
    { icon: "weight" as const, value: (p.birthWeight ?? "").trim() },
    { icon: "time" as const, value: (p.birthTime ?? "").trim() },
  ].filter((i) => i.value);
}

/** Name (+ English name) between sprigs and the date line. Returns the y just under the header. */
function birthHeader(c: CanvasRenderingContext2D, p: CaptionParams, y: number, color: string, accent: string, script = "Sacramento", size = 300, berries = false): number {
  const nf = nameFont(p.title, berries ? "Sacramento" : script);
  const thick = berries && !hasHe(p.title);
  const t = text(c, p.title, CX, y, nf.weight, size, nf.family, { fill: color, stroke: thick ? color : undefined, strokeW: 6, maxW: 1700 });
  const tsz = t.size || size;
  const sprigFn = berries ? berrySprig : leafSprig;
  sprigFn(c, CX - t.w / 2 - tsz * 0.12, y + tsz * 0.13, -1, accent, tsz * 0.55);
  sprigFn(c, CX + t.w / 2 + tsz * 0.12, y + tsz * 0.13, 1, accent, tsz * 0.55);
  let yy = y + tsz * (hasHe(p.title) ? 0.5 : berries ? 0.52 : 0.8);
  const en = (p.birthNameEn ?? "").trim();
  if (en) {
    yy += 40;
    text(c, en, CX, yy, 400, 150, "Sacramento", { fill: color, maxW: 1500 });
    yy += 120;
  }
  const dl = birthDateLine(p);
  if (dl) {
    text(c, dl, CX, yy, berries ? 500 : 400, berries ? 66 : 58, berries ? "Varela Round" : "Heebo", { fill: color, spacing: 8, maxW: 2200 });
    yy += 50;
  }
  return yy;
}

const BIRTH_STYLES: CaptionStyle[] = [
  {
    id: "birth-columns",
    cat: "birth",
    name: "שם, קו ושלוש עמודות",
    color: "#4a3a33",
    accent: "#4a3a33",
    draw(c, p) {
      const bottom = birthHeader(c, p, CY - 380, p.color, p.accent);
      const items = birthItems(p);
      if (!items.length) return;
      const colW = 330;
      const w = colW * items.length;
      const top = Math.max(CY - 70, bottom + 50);
      line(c, CX - w / 2 - 20, top, CX + w / 2 + 20, top, p.accent, 5);
      items.forEach((it, i) => {
        // first item on the right (Hebrew reading order)
        const x = CX + w / 2 - colW / 2 - i * colW;
        birthIcon(c, it.icon, x, top + 110, 64, p.accent);
        text(c, it.value, x, top + 220, 400, 62, "Heebo", { fill: p.color, maxW: colW - 30 });
        if (i < items.length - 1) line(c, x - colW / 2, top, x - colW / 2, top + 300, p.accent, 5);
      });
    },
  },
  {
    id: "birth-columns-white",
    cat: "birth",
    name: "עמודות בלבן (לתמונה כהה)",
    color: "#fbf6ee",
    accent: "#fbf6ee",
    draw(c, p) {
      BIRTH_STYLES[0].draw(c, p);
    },
  },
  {
    id: "birth-row",
    cat: "birth",
    name: "שורה אחת עם נקודות",
    color: "#3e3029",
    accent: "#b89a7a",
    draw(c, p) {
      const bottom = birthHeader(c, p, CY - 260, p.color, p.accent, "Great Vibes", 280);
      const items = birthItems(p);
      if (!items.length) return;
      const values = items.map((i) => i.value);
      const joined = values.join("   •   ");
      text(c, joined, CX, Math.max(CY + 130, bottom + 70), 400, 66, "Heebo", { fill: p.color, spacing: 6 });
    },
  },
  {
    id: "birth-badges",
    cat: "birth",
    name: "עיגולים עם סמלים",
    color: "#ffffff",
    accent: "#c9a99a",
    draw(c, p) {
      const bottom = birthHeader(c, p, CY - 420, shade(p.accent, -0.45), p.accent, "Dancing Script", 260);
      const items = birthItems(p);
      const gap = 380;
      const cyb = Math.max(CY + 90, bottom + 200);
      items.forEach((it, i) => {
        const x = CX + ((items.length - 1) / 2) * gap - i * gap;
        c.save();
        c.fillStyle = p.accent;
        c.beginPath();
        c.arc(x, cyb, 160, 0, Math.PI * 2);
        c.fill();
        c.restore();
        birthIcon(c, it.icon, x, cyb - 50, 54, p.color);
        text(c, it.value, x, cyb + 45, 600, 52, "Heebo", { fill: p.color, maxW: 260 });
      });
    },
  },
  {
    id: "birth-list",
    cat: "birth",
    name: "רשימה עם סמלים",
    color: "#3e3029",
    accent: "#a18266",
    draw(c, p) {
      const nf = nameFont(p.title, "Great Vibes");
      text(c, p.title, CX, CY - 400, nf.weight, 280, nf.family, { fill: p.color });
      const en = (p.birthNameEn ?? "").trim();
      if (en) text(c, en, CX, CY - 220, 400, 140, "Sacramento", { fill: p.color, maxW: 1500 });
      text(c, birthDateLine(p), CX, en ? CY - 100 : CY - 200, 400, 60, "Heebo", { fill: p.accent, spacing: 10, maxW: 2200 });
      const items = birthItems(p);
      items.forEach((it, i) => {
        const y = CY + 20 + i * 130;
        birthIcon(c, it.icon, CX + 170, y, 56, p.accent);
        text(c, it.value, CX + 100, y, 400, 64, "Heebo", { fill: p.color, align: "right" });
      });
    },
  },
  {
    id: "birth-card",
    cat: "birth",
    name: "כרטיס מלא (לא שקוף)",
    color: "#4a3a33",
    accent: "#efe4d3",
    draw(c, p) {
      c.save();
      c.fillStyle = p.accent;
      c.shadowColor = "rgba(0,0,0,0.12)";
      c.shadowBlur = 30;
      c.shadowOffsetY = 12;
      roundRect(c, CX - 760, CY - 560, 1520, 1080, 40);
      c.fill();
      c.restore();
      c.save();
      c.strokeStyle = p.color;
      c.globalAlpha = 0.35;
      c.lineWidth = 3;
      roundRect(c, CX - 720, CY - 520, 1440, 1000, 28);
      c.stroke();
      c.restore();
      BIRTH_STYLES[0].draw(c, { ...p, accent: p.color });
    },
  },
  {
    id: "birth-glass",
    cat: "birth",
    name: "כרטיס חצי שקוף",
    color: "#fbf6ee",
    accent: "#3e3029",
    draw(c, p) {
      c.save();
      c.globalAlpha = 0.35;
      c.fillStyle = p.accent;
      roundRect(c, CX - 760, CY - 560, 1520, 1080, 40);
      c.fill();
      c.restore();
      BIRTH_STYLES[0].draw(c, { ...p, accent: p.color });
    },
  },
  {
    id: "birth-circle",
    cat: "birth",
    name: "שם במסלול עגול",
    color: "#4a2f26",
    accent: "#c49a6c",
    draw(c, p) {
      const items = birthItems(p);
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 5;
      c.beginPath();
      c.arc(CX, CY, 400, 0, Math.PI * 2);
      c.stroke();
      c.restore();
      arcText(c, p.title, CX, CY, 490, true, hasHe(p.title) ? 700 : 400, 150, hasHe(p.title) ? "Frank Ruhl Libre" : "Allura", p.color, 4);
      arcText(c, birthDateLine(p), CX, CY, 480, false, 400, 56, "Heebo", p.accent, 8);
      const en = (p.birthNameEn ?? "").trim();
      if (en) text(c, en, CX, CY - 250, 400, 110, "Sacramento", { fill: p.color, maxW: 600 });
      items.forEach((it, i) => {
        const y = CY - 110 + i * 120;
        birthIcon(c, it.icon, CX + 150, y, 50, p.accent);
        text(c, it.value, CX + 90, y, 400, 58, "Heebo", { fill: p.color, align: "right", maxW: 420 });
      });
    },
  },
];

CAPTION_STYLES.push(...BIRTH_STYLES);

// ---------- inspired by the owner's examples (2026-12-02) ----------
// 1 thin script name between two sprigs ("Elcanan"); 2 three stacked weights: thin / heavy / handwritten
// ("תמיד / יש סיבה / לחייך"); 3 bold title with a handwritten line crossing it ("לסבא וסבתא" + "שנה טובה");
// 4 small serif heading over a long handwritten line ("Para los abuelos"); 5 a square frame of small
// flowers and leaves with a centred poem (script first line, the name in script, the rest thin).

/** Handwriting-like font for the text: Amatic SC for Hebrew, a script font for English. */
function handFont(s: string, script = "Allura") {
  if (hasHe(s)) return curHeHand ? { family: curHeHand, weight: 400 as number | string } : { family: "Amatic SC", weight: 700 as number | string };
  return { family: script, weight: 400 as number | string };
}
function thinFont(s: string) {
  return hasHe(s) ? { family: "Heebo", weight: 200 as number | string } : { family: "Josefin Sans", weight: 300 as number | string };
}

function poemLines(p: CaptionParams) {
  return (p.poem ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 12);
}

/** Square frame band filled with small flowers and leaves (fixed pattern, warm palette). */
function flowerBand(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, band: number, bg: string | null) {
  const r = rng(20261202);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.rect(x + band, y + band, w - band * 2, h - band * 2);
  c.clip("evenodd");
  if (bg) {
    c.fillStyle = bg;
    c.fillRect(x, y, w, h);
  }
  const petals = ["#c97b63", "#e7b96a", "#b5655a", "#d9a07a", "#e9c58c", "#a85a54"];
  const leafC = "#9c9a76";
  const per = (w + h) * 2 / 22;
  for (let i = 0; i < per * 3; i++) {
    // random point inside the band
    const side = Math.floor(r() * 4);
    const along = r();
    const across = r() * band;
    let px: number;
    let py: number;
    if (side === 0) { px = x + along * w; py = y + across; }
    else if (side === 1) { px = x + along * w; py = y + h - across; }
    else if (side === 2) { px = x + across; py = y + along * h; }
    else { px = x + w - across; py = y + along * h; }
    if (r() < 0.45) {
      naturalLeaf(c, px, py, 22 + r() * 18, r() * Math.PI * 2, leafC);
    } else {
      const rad = 7 + r() * 9;
      const n = 5 + Math.floor(r() * 4);
      const col = petals[Math.floor(r() * petals.length)];
      c.fillStyle = col;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        c.beginPath();
        c.ellipse(px + Math.cos(a) * rad * 0.7, py + Math.sin(a) * rad * 0.7, rad * 0.55, rad * 0.32, a, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = shade(col, -0.35);
      c.beginPath();
      c.arc(px, py, rad * 0.3, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.restore();
}

function poemFrame(c: CanvasRenderingContext2D, p: CaptionParams, solid: boolean) {
  const S = 1340;
  const x = CX - S / 2;
  const y = CY - S / 2 + 20;
  const band = 78;
  flowerBand(c, x, y, S, S, band, solid ? "#f1e5d3" : null);
  c.save();
  if (solid) {
    c.fillStyle = p.accent;
    c.fillRect(x + band, y + band, S - band * 2, S - band * 2);
  }
  c.strokeStyle = "#ffffff";
  c.lineWidth = 6;
  c.strokeRect(x + band + 6, y + band + 6, S - band * 2 - 12, S - band * 2 - 12);
  c.restore();
  const lines = poemLines(p);
  const first = lines[0] ?? "";
  const rest = lines.slice(1);
  const rows: Array<{ s: string; kind: "script" | "name" | "thin" }> = [];
  if (first) rows.push({ s: first, kind: "script" });
  if (p.title) rows.push({ s: p.title, kind: "name" });
  for (const l of rest) rows.push({ s: l, kind: "thin" });
  if (p.sub) rows.push({ s: p.sub, kind: "thin" });
  const lh = Math.min(130, 960 / Math.max(rows.length, 1));
  let yy = CY + 20 - ((rows.length - 1) * lh) / 2;
  const inner = S - band * 2 - 120;
  for (const row of rows) {
    if (row.kind === "name") {
      const f = handFont(row.s, "Great Vibes");
      text(c, row.s, CX, yy, f.weight, lh * 1.05, f.family, { fill: p.color, maxW: inner });
    } else if (row.kind === "script") {
      const f = handFont(row.s);
      text(c, row.s, CX, yy, f.weight, lh * 0.8, f.family, { fill: p.color, maxW: inner });
    } else {
      const f = thinFont(row.s);
      text(c, row.s, CX, yy, f.weight, lh * 0.56, f.family, { fill: p.color, maxW: inner });
    }
    yy += lh;
  }
}

const INSPO_STYLES: CaptionStyle[] = [
  {
    id: "insp-script-sprigs",
    cat: "inspo",
    name: "שם בכתב יד עם ענפונים",
    color: "#f7f1e8",
    accent: "#f7f1e8",
    draw(c, p) {
      // Same as the owner's "Elcanan" example: thin monoline script, small leafy sprigs at mid-letter height on both sides.
      const f = nameFont(p.title, "Sacramento");
      const t = text(c, p.title, CX, CY - 30, f.weight, 340, f.family, { fill: p.color, maxW: 1900 });
      const sz = t.size || 340;
      leafSprig(c, CX - t.w / 2 - sz * 0.12, CY - 30 + sz * 0.13, -1, p.accent, sz * 0.55);
      leafSprig(c, CX + t.w / 2 + sz * 0.12, CY - 30 + sz * 0.13, 1, p.accent, sz * 0.55);
      text(c, p.sub, CX, CY + sz * 0.55, 400, 58, "Heebo", { fill: p.color, spacing: 12 });
    },
  },
  {
    id: "insp-three-weights",
    cat: "inspo",
    name: "שלוש שורות: דק / עבה / כתב יד",
    color: "#ffffff",
    accent: "#ffffff",
    draw(c, p) {
      // "תמיד יש סיבה לחייך" -> first word thin, middle heavy, last word handwritten
      const words = p.title.split(/\s+/).filter(Boolean);
      const a = words.length >= 3 ? words[0] : words.length === 2 ? words[0] : "";
      const last = words.length >= 2 ? words[words.length - 1] : "";
      const mid = words.length >= 3 ? words.slice(1, -1).join(" ") : words.length === 1 ? words[0] : "";
      const thin = thinFont(a || mid);
      text(c, a, CX, CY - 250, thin.weight, 230, thin.family, { fill: p.color });
      text(c, mid, CX, CY - 40, 900, 270, hasHe(mid) ? "Heebo" : "Montserrat", { fill: p.color });
      const h = handFont(last);
      text(c, last, CX - 40, CY + 200, h.weight, 300, h.family, { fill: p.accent, rotate: -0.08 });
      text(c, p.sub, CX, CY + 380, 400, 56, "Heebo", { fill: p.color, spacing: 12 });
    },
  },
  {
    id: "insp-bold-overlay",
    cat: "inspo",
    name: "כותרת עבה וכתב יד חוצה",
    color: "#a8876b",
    accent: "#ffffff",
    draw(c, p) {
      const t = text(c, p.title, CX, CY - 40, 900, 280, hasHe(p.title) ? "Heebo" : "Montserrat", { fill: p.color });
      const h = handFont(p.sub);
      text(c, p.sub, CX + t.w * 0.18, CY + 90, h.weight, 230, h.family, { fill: p.accent, rotate: -0.07, shadow: { color: "rgba(0,0,0,0.12)", blur: 8, y: 3 } });
    },
  },
  {
    id: "insp-serif-script-line",
    cat: "inspo",
    name: "כותרת קטנה ושורת כתב יד ארוכה",
    color: "#ffffff",
    accent: "#ffffff",
    draw(c, p) {
      text(c, p.title, CX, CY - 90, hasHe(p.title) ? 500 : 400, 120, hasHe(p.title) ? "Frank Ruhl Libre" : "Playfair Display", { fill: p.color });
      const h = handFont(p.sub, "Great Vibes");
      text(c, p.sub, CX, CY + 50, h.weight, 150, h.family, { fill: p.accent, maxW: 2800 });
    },
  },
  {
    id: "insp-poem-frame",
    cat: "inspo",
    name: "מסגרת פרחים עם שיר (רקע מלא)",
    color: "#a3968a",
    accent: "#f2e6d8",
    draw(c, p) {
      poemFrame(c, p, true);
    },
  },
  {
    id: "insp-poem-frame-clear",
    cat: "inspo",
    name: "מסגרת פרחים שקופה עם שיר",
    color: "#7d6f63",
    accent: "#f2e6d8",
    draw(c, p) {
      poemFrame(c, p, false);
    },
  },
  {
    id: "insp-poem-plain",
    cat: "inspo",
    name: "שיר בלי מסגרת",
    color: "#7d6f63",
    accent: "#c49a6c",
    draw(c, p) {
      const lines = poemLines(p);
      const rows = [lines[0] ?? "", p.title, ...lines.slice(1)].filter(Boolean);
      const lh = Math.min(100, 1100 / Math.max(rows.length, 1));
      let yy = CY - ((rows.length - 1) * lh) / 2;
      rows.forEach((row, i) => {
        if (row === p.title) {
          const f = handFont(row, "Great Vibes");
          text(c, row, CX, yy, f.weight, lh * 1.1, f.family, { fill: p.accent });
        } else if (i === 0) {
          const f = handFont(row);
          text(c, row, CX, yy, f.weight, lh * 0.8, f.family, { fill: p.color });
        } else {
          const f = thinFont(row);
          text(c, row, CX, yy, f.weight, lh * 0.5, f.family, { fill: p.color });
        }
        yy += lh;
      });
    },
  },
];

CAPTION_STYLES.push(...INSPO_STYLES);

// ---------- special ideas for albums ----------

function cut(c: CanvasRenderingContext2D, draw: () => void) {
  c.save();
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "#000";
  draw();
  c.restore();
}

function footprint(c: CanvasRenderingContext2D, x: number, y: number, s: number, flip: boolean, color: string, rot = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale((flip ? -1 : 1) * s / 100, s / 100);
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(0, 20, 34, 62, 0.12, 0, Math.PI * 2);
  c.fill();
  const toes: Array<[number, number, number]> = [[-20, -58, 13], [-1, -66, 11], [15, -62, 9.5], [27, -53, 8], [35, -41, 7]];
  for (const [tx, ty, r] of toes) {
    c.beginPath();
    c.arc(tx, ty, r, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function balloon(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, stringLen = 260, sway = 1) {
  c.save();
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.2);
  g.addColorStop(0, shade(color, 0.45));
  g.addColorStop(1, shade(color, -0.12));
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(x, y, r * 0.86, r, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(x - 12, y + r + 14);
  c.lineTo(x + 12, y + r + 14);
  c.lineTo(x, y + r - 4);
  c.closePath();
  c.fill();
  c.strokeStyle = shade(color, -0.3);
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x, y + r + 14);
  c.bezierCurveTo(x + 40 * sway, y + r + stringLen * 0.35, x - 40 * sway, y + r + stringLen * 0.7, x + 10 * sway, y + r + stringLen);
  c.stroke();
  c.restore();
}

function cloud(c: CanvasRenderingContext2D, x: number, y: number, w: number, color: string, shadow = true) {
  const h = w * 0.3;
  c.save();
  if (shadow) {
    c.shadowColor = "rgba(90,110,140,0.18)";
    c.shadowBlur = 30;
    c.shadowOffsetY = 12;
  }
  c.fillStyle = color;
  c.beginPath();
  const bumps: Array<[number, number, number]> = [
    [-0.32, 0.12, 0.26], [-0.12, -0.08, 0.32], [0.14, -0.14, 0.36], [0.36, 0.06, 0.26], [0, 0.2, 0.3],
  ];
  for (const [bx, by, br] of bumps) {
    c.moveTo(x + bx * w + br * w, y + by * h * 2);
    c.arc(x + bx * w, y + by * h * 2, br * w, 0, Math.PI * 2);
  }
  c.fill();
  c.restore();
}

const IDEA_STYLES: CaptionStyle[] = [
  {
    id: "idea-polaroid",
    cat: "ideas",
    name: "פולארויד עם חלון שקוף",
    photoSlot: true,
    color: "#4a3a33",
    accent: "#ffffff",
    draw(c, p) {
      const w = 980;
      const h = 1180;
      const x = CX - w / 2;
      const y = CY - h / 2;
      c.save();
      c.translate(CX, CY);
      c.rotate(-0.025);
      c.translate(-CX, -CY);
      c.fillStyle = p.accent;
      c.shadowColor = "rgba(0,0,0,0.22)";
      c.shadowBlur = 36;
      c.shadowOffsetY = 16;
      c.fillRect(x, y, w, h);
      c.restore();
      // transparent window: the photo shows through when the PNG is placed on it
      cut(c, () => {
        c.translate(CX, CY);
        c.rotate(-0.025);
        c.translate(-CX, -CY);
        c.fillRect(x + 60, y + 60, w - 120, w - 120);
      });
      // optional photo in the window (cover fit, same tilt as the frame)
      if (p.photo && p.photo.naturalWidth) {
        const img = p.photo;
        const win = w - 120;
        const k = Math.max(win / img.naturalWidth, win / img.naturalHeight);
        const dw = img.naturalWidth * k;
        const dh = img.naturalHeight * k;
        c.save();
        c.translate(CX, CY);
        c.rotate(-0.025);
        c.translate(-CX, -CY);
        c.beginPath();
        c.rect(x + 60, y + 60, win, win);
        c.clip();
        c.drawImage(img, x + 60 + (win - dw) / 2, y + 60 + (win - dh) / 2, dw, dh);
        c.restore();
      }
      const f = handFont(p.title, "Sacramento");
      text(c, p.title, CX, y + w + 40, f.weight, 150, f.family, { fill: p.color, maxW: w - 120, rotate: -0.025 });
      text(c, p.sub, CX, y + w + 150, 400, 46, "Heebo", { fill: p.color, spacing: 10, maxW: w - 160, rotate: -0.025 });
    },
  },
  {
    id: "idea-ticket",
    cat: "ideas",
    name: "כרטיס כניסה",
    color: "#ffffff",
    accent: "#c98e8e",
    draw(c, p) {
      const w = 2000;
      const h = 760;
      const x = CX - w / 2;
      const y = CY - h / 2;
      c.save();
      c.fillStyle = p.accent;
      roundRect(c, x, y, w, h, 40);
      c.fill();
      c.restore();
      cut(c, () => {
        for (const [ax, ay, r] of [[x, CY, 70], [x + w, CY, 70], [x + w * 0.72, y, 40], [x + w * 0.72, y + h, 40]] as const) {
          c.beginPath();
          c.arc(ax, ay, r, 0, Math.PI * 2);
          c.fill();
        }
      });
      c.save();
      c.strokeStyle = p.color;
      c.lineWidth = 5;
      c.setLineDash([16, 16]);
      c.beginPath();
      c.moveTo(x + w * 0.72, y + 60);
      c.lineTo(x + w * 0.72, y + h - 60);
      c.stroke();
      c.restore();
      text(c, "ADMIT ONE", x + w * 0.86, CY - 60, 600, 60, "Montserrat", { fill: p.color, spacing: 12, maxW: w * 0.24 });
      text(c, p.sub, x + w * 0.86, CY + 60, 400, 64, "Heebo", { fill: p.color, maxW: w * 0.24 });
      text(c, (p.en ?? "").toUpperCase(), x + w * 0.36, CY - 180, 400, 56, "Montserrat", { fill: p.color, spacing: 24, maxW: w * 0.6 });
      text(c, p.title, x + w * 0.36, CY + 20, 800, 220, hasHe(p.title) ? "Heebo" : "Playfair Display", { fill: p.color, maxW: w * 0.62 });
    },
  },
  {
    id: "idea-stamp",
    cat: "ideas",
    name: "בול דואר",
    color: "#6b4f3f",
    accent: "#f4ece0",
    draw(c, p) {
      const w = 1000;
      const h = 1200;
      const x = CX - w / 2;
      const y = CY - h / 2;
      c.save();
      c.fillStyle = p.accent;
      c.shadowColor = "rgba(0,0,0,0.15)";
      c.shadowBlur = 20;
      c.shadowOffsetY = 8;
      c.fillRect(x, y, w, h);
      c.restore();
      cut(c, () => {
        c.beginPath();
        const r = 22;
        for (let i = 0; i <= 20; i++) {
          c.moveTo(x + (w / 20) * i + r, y);
          c.arc(x + (w / 20) * i, y, r, 0, Math.PI * 2);
          c.moveTo(x + (w / 20) * i + r, y + h);
          c.arc(x + (w / 20) * i, y + h, r, 0, Math.PI * 2);
        }
        for (let i = 0; i <= 24; i++) {
          c.moveTo(x + r, y + (h / 24) * i);
          c.arc(x, y + (h / 24) * i, r, 0, Math.PI * 2);
          c.moveTo(x + w + r, y + (h / 24) * i);
          c.arc(x + w, y + (h / 24) * i, r, 0, Math.PI * 2);
        }
        c.fill();
      });
      c.save();
      c.strokeStyle = p.color;
      c.lineWidth = 4;
      c.strokeRect(x + 70, y + 70, w - 140, h - 140);
      c.restore();
      heart(c, CX, CY - 250, 220, shade(p.color, 0.35));
      text(c, p.title, CX, CY + 40, 700, 160, hasHe(p.title) ? "David Libre" : "Playfair Display", { fill: p.color, maxW: w - 220 });
      text(c, p.sub, CX, CY + 200, 400, 60, "Heebo", { fill: p.color, spacing: 12, maxW: w - 240 });
      text(c, (p.en ?? "").toUpperCase(), CX, y + h - 140, 600, 44, "Montserrat", { fill: p.color, spacing: 16, maxW: w - 240 });
    },
  },
  {
    id: "idea-cloud",
    cat: "ideas",
    name: "שם בתוך ענן",
    color: "#7fa6c8",
    accent: "#ffffff",
    draw(c, p) {
      cloud(c, CX, CY + 40, 1350, p.accent);
      text(c, p.title, CX, CY - 10, 700, 200, hasHe(p.title) ? "Fredoka" : "Fredoka", { fill: p.color, maxW: 1000 });
      text(c, p.sub, CX, CY + 140, 500, 64, "Fredoka", { fill: shade(p.color, 0.2), maxW: 900 });
      star(c, CX - 820, CY - 300, 34, "#f5c84c");
      star(c, CX + 800, CY - 260, 26, "#f5c84c");
      star(c, CX + 880, CY + 120, 18, "#f5c84c");
    },
  },
  {
    id: "idea-rainbow",
    cat: "ideas",
    name: "קשת בענן",
    color: "#7a6a8a",
    accent: "#ffffff",
    draw(c, p) {
      const cols = ["#f2b5a7", "#f6d29a", "#bfd8b0", "#a9cbe0"];
      c.save();
      c.lineCap = "round";
      cols.forEach((col, i) => {
        c.strokeStyle = col;
        c.lineWidth = 70;
        c.beginPath();
        c.arc(CX, CY + 220, 560 - i * 80, Math.PI, 0);
        c.stroke();
      });
      c.restore();
      cloud(c, CX - 560, CY + 230, 360, p.accent);
      cloud(c, CX + 560, CY + 230, 360, p.accent);
      text(c, p.title, CX, CY + 130, 700, 170, "Fredoka", { fill: p.color, maxW: 560 });
      text(c, p.sub, CX, CY + 400, 500, 70, "Fredoka", { fill: p.color, maxW: 1400 });
    },
  },
  {
    id: "idea-moon",
    cat: "ideas",
    name: "ירח וכוכבים",
    color: "#4a5578",
    accent: "#e9c97a",
    draw(c, p) {
      // crescent moon on the right of the text
      const mx = CX + 760;
      c.save();
      c.fillStyle = p.accent;
      c.beginPath();
      c.arc(mx, CY - 40, 300, 0, Math.PI * 2);
      c.fill();
      c.restore();
      cut(c, () => {
        c.beginPath();
        c.arc(mx + 130, CY - 120, 270, 0, Math.PI * 2);
        c.fill();
      });
      for (const [sx, sy, r] of [[CX + 980, CY - 300, 30], [CX + 1020, CY + 160, 20], [CX + 860, CY + 290, 16], [CX - 900, CY - 260, 24], [CX - 980, CY + 120, 16]] as const) {
        star(c, sx, sy, r, p.accent);
      }
      text(c, p.title, CX - 120, CY - 60, 400, 230, hasHe(p.title) ? "Bellefair" : "Playfair Display", { fill: p.color, maxW: 1500 });
      text(c, p.sub, CX - 120, CY + 120, 400, 70, "Heebo", { fill: p.color, spacing: 14, maxW: 1400 });
    },
  },
  {
    id: "idea-footprints",
    cat: "ideas",
    name: "טביעות רגליים של תינוק",
    color: "#5a4a42",
    accent: "#e4a5b1",
    draw(c, p) {
      text(c, p.title, CX, CY - 160, 400, 230, hasHe(p.title) ? "Frank Ruhl Libre" : "Sacramento", { fill: p.color });
      footprint(c, CX - 120, CY + 180, 150, false, p.accent, -0.12);
      footprint(c, CX + 120, CY + 140, 150, true, p.accent, 0.12);
      text(c, p.sub, CX, CY + 420, 400, 64, "Heebo", { fill: p.color, spacing: 14 });
    },
  },
  {
    id: "idea-heartbeat",
    cat: "ideas",
    name: "קו דופק עם לב",
    color: "#4a3a33",
    accent: "#d06d84",
    draw(c, p) {
      text(c, p.title, CX, CY - 220, 400, 210, hasHe(p.title) ? "Frank Ruhl Libre" : "Sacramento", { fill: p.color });
      const y = CY + 30;
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 8;
      c.lineJoin = "round";
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(CX - 1000, y);
      c.lineTo(CX - 380, y);
      c.lineTo(CX - 320, y - 90);
      c.lineTo(CX - 260, y + 110);
      c.lineTo(CX - 200, y - 40);
      c.lineTo(CX - 160, y);
      c.lineTo(CX - 120, y);
      c.stroke();
      c.beginPath();
      c.moveTo(CX + 120, y);
      c.lineTo(CX + 1000, y);
      c.stroke();
      c.restore();
      heart(c, CX, y + 5, 300, p.accent);
      text(c, p.sub, CX, CY + 230, 400, 66, "Heebo", { fill: p.color, spacing: 14 });
    },
  },
  {
    id: "idea-balloons",
    cat: "ideas",
    name: "בלונים",
    color: "#5b4a6b",
    accent: "#e8a2b0",
    draw(c, p) {
      balloon(c, CX - 820, CY - 200, 170, p.accent, 300, 1);
      balloon(c, CX - 600, CY - 280, 140, "#f2c98a", 360, -1);
      balloon(c, CX + 640, CY - 260, 150, "#a9cbe0", 340, 1);
      balloon(c, CX + 840, CY - 170, 175, p.accent, 300, -1);
      text(c, p.title, CX, CY - 60, 700, 230, "Fredoka", { fill: p.color, maxW: 1100 });
      text(c, p.sub, CX, CY + 130, 500, 74, "Fredoka", { fill: p.color, maxW: 1100 });
    },
  },
  {
    id: "idea-big-number",
    cat: "ideas",
    name: "מספר גדול (גיל) עם שם",
    color: "#3e3029",
    accent: "#d9b898",
    draw(c, p) {
      // the line under the title is the big number (e.g. 1); without a number the first letter is used
      const num = /\d/.test(p.sub) ? p.sub.replace(/[^\d]/g, "").slice(0, 3) : Array.from(p.title)[0] ?? "";
      text(c, num, CX, CY - 20, 900, 1100, "Playfair Display", { fill: p.accent, alpha: 0.55 });
      const f = handFont(p.title, "Sacramento");
      text(c, p.title, CX, CY + 40, f.weight, 260, f.family, { fill: p.color, maxW: 1800 });
    },
  },
  {
    id: "idea-magazine",
    cat: "ideas",
    name: "כותרת של מגזין",
    color: "#2b2b2b",
    accent: "#a18266",
    draw(c, p) {
      text(c, ((p.en ?? "") || "THE STORY OF").toUpperCase(), CX, CY - 330, 400, 64, "Montserrat", { fill: p.accent, spacing: 40 });
      text(c, p.title, CX, CY - 80, 700, 400, hasHe(p.title) ? "Frank Ruhl Libre" : "Playfair Display", { fill: p.color, maxW: 2700 });
      line(c, CX - 900, CY + 160, CX + 900, CY + 160, p.color, 4);
      line(c, CX - 900, CY + 176, CX + 900, CY + 176, p.color, 2);
      text(c, p.sub, CX, CY + 260, 400, 64, "Heebo", { fill: p.color, spacing: 16 });
      text(c, "VOL. 01", CX + 820, CY + 260, 600, 44, "Montserrat", { fill: p.accent, spacing: 10 });
      text(c, "№ 1", CX - 820, CY + 260, 600, 44, "Montserrat", { fill: p.accent, spacing: 10 });
    },
  },
  {
    id: "idea-outline-word",
    cat: "ideas",
    name: "מילה גדולה במתאר מאחורי השם",
    color: "#3e3029",
    accent: "#c49a6c",
    draw(c, p) {
      const word = ((p.en ?? "") || "LOVE").toUpperCase();
      text(c, word, CX, CY - 20, 900, 560, "Montserrat", { stroke: p.accent, strokeW: 6, spacing: 30, alpha: 0.7 });
      const f = handFont(p.title, "Sacramento");
      text(c, p.title, CX, CY + 20, f.weight, 300, f.family, { fill: p.color, maxW: 2000 });
      text(c, p.sub, CX, CY + 330, 400, 60, "Heebo", { fill: p.color, spacing: 16 });
    },
  },
  {
    id: "idea-wavy-ribbon",
    cat: "ideas",
    name: "סרט גלי מתנופף",
    color: "#ffffff",
    accent: "#b98a8a",
    draw(c, p) {
      const w = 2000;
      const h = 230;
      const x0 = CX - w / 2;
      const wave = (x: number) => Math.sin(((x - x0) / w) * Math.PI * 2) * 50;
      c.save();
      // folded ends
      c.fillStyle = shade(p.accent, -0.25);
      for (const side of [-1, 1]) {
        const ex = side < 0 ? x0 : x0 + w;
        const ey = CY - 60 + wave(ex) + 50;
        c.beginPath();
        c.moveTo(ex, ey - h / 2);
        c.lineTo(ex + side * 180, ey - h / 2);
        c.lineTo(ex + side * 120, ey);
        c.lineTo(ex + side * 180, ey + h / 2);
        c.lineTo(ex, ey + h / 2);
        c.closePath();
        c.fill();
      }
      c.fillStyle = p.accent;
      c.beginPath();
      for (let x = x0; x <= x0 + w; x += 20) c.lineTo(x, CY - 60 - h / 2 + wave(x));
      for (let x = x0 + w; x >= x0; x -= 20) c.lineTo(x, CY - 60 + h / 2 + wave(x));
      c.closePath();
      c.fill();
      c.restore();
      text(c, p.title, CX, CY - 60, 700, 150, hasHe(p.title) ? "Suez One" : "Playfair Display", { fill: p.color, maxW: w - 300 });
      text(c, p.sub, CX, CY + 160, 400, 66, "Heebo", { fill: p.accent, spacing: 16 });
    },
  },
];

CAPTION_STYLES.push(...IDEA_STYLES);

// ---------- extra: two-line capitals ("NOA / NEW BORN") and album covers ----------

const EXTRA_STYLES: CaptionStyle[] = [
  {
    id: "insp-two-line-caps",
    cat: "inspo",
    name: "שתי שורות: שם עדין ומילה עבה",
    color: "#f3e6d6",
    accent: "#f3e6d6",
    draw(c, p) {
      // owner's example: "NOA" light and see-through, "NEW BORN" bold under it, clean capitals
      const top = p.title;
      const bottom = p.sub || (p.en ?? "");
      const sansTop = hasHe(top) ? "Heebo" : "Montserrat";
      const sansBottom = hasHe(bottom) ? "Heebo" : "Montserrat";
      text(c, hasHe(top) ? top : top.toUpperCase(), CX, CY - 120, hasHe(top) ? 400 : 600, 230, sansTop, { fill: p.color, alpha: 0.6, spacing: 14 });
      text(c, hasHe(bottom) ? bottom : bottom.toUpperCase(), CX, CY + 110, hasHe(bottom) ? 800 : 600, 250, sansBottom, { fill: p.accent, spacing: 10 });
    },
  },
  {
    id: "insp-script-over-caps",
    cat: "inspo",
    name: "שם בכתב יד מעל מילה עבה",
    color: "#f3e6d6",
    accent: "#4a3b40",
    draw(c, p) {
      // owner's example: "Ari" in a thin script overlapping the top-left of bold capitals "NEW BORN"
      const word = p.sub || (p.en ?? "");
      const fam = hasHe(word) ? "Heebo" : "Montserrat";
      const t = text(c, hasHe(word) ? word : word.toUpperCase(), CX, CY + 60, hasHe(word) ? 800 : 600, 300, fam, { fill: p.color, spacing: 12 });
      const f = handFont(p.title, "Sacramento");
      // the script name starts over the reading-start corner of the name: right for a Hebrew name ("שירה"), left for English ("Ari")
      const he = hasHe(p.title);
      if (he) {
        // large Hebrew handwriting crossing the middle of the word, like the "שירה" example
        text(c, p.title, CX + t.w * 0.08, CY - 70, f.weight, 480, f.family, { fill: p.accent, alpha: 0.85, rotate: 0.02, maxW: t.w * 0.9 });
      } else {
        text(c, p.title, CX - t.w / 2 + 60, CY - 120, f.weight, 260, f.family, { fill: p.accent, align: "left", alpha: 0.85, rotate: -0.04, maxW: 2200 });
      }
    },
  },
  {
    id: "cover-minimal",
    cat: "covers",
    name: "כריכה מינימליסטית",
    color: "#3e3029",
    accent: "#a18266",
    draw(c, p) {
      text(c, (p.en ?? "").toUpperCase(), CX, CY - 250, 400, 60, "Montserrat", { fill: p.accent, spacing: 40 });
      text(c, p.title, CX, CY - 40, 300, 280, hasHe(p.title) ? "Frank Ruhl Libre" : "Cormorant Garamond", { fill: p.color, spacing: 20 });
      line(c, CX - 120, CY + 140, CX + 120, CY + 140, p.accent, 3);
      text(c, p.sub, CX, CY + 230, 400, 60, "Heebo", { fill: p.color, spacing: 20 });
    },
  },
  {
    id: "cover-emboss",
    cat: "covers",
    name: "כריכה בהטבעה",
    color: "#c9b8a6",
    accent: "#c9b8a6",
    draw(c, p) {
      // embossed look: a dark lower edge and a light upper edge around the letters
      const fam = hasHe(p.title) ? "Frank Ruhl Libre" : "Playfair Display";
      text(c, p.title, CX + 3, CY - 30 + 4, 500, 300, fam, { fill: "rgba(60,40,30,0.45)" });
      text(c, p.title, CX - 2, CY - 30 - 3, 500, 300, fam, { fill: "rgba(255,255,255,0.7)" });
      text(c, p.title, CX, CY - 30, 500, 300, fam, { fill: p.color });
      text(c, p.sub, CX + 2, CY + 172, 400, 70, "Heebo", { fill: "rgba(60,40,30,0.4)", spacing: 18 });
      text(c, p.sub, CX, CY + 170, 400, 70, "Heebo", { fill: p.color, spacing: 18 });
    },
  },
  {
    id: "cover-gold-foil",
    cat: "covers",
    name: "כריכה בהטבעת זהב",
    color: "#b8893a",
    accent: "#b8893a",
    fixedColors: true,
    draw(c, p) {
      const fam = hasHe(p.title) ? "Frank Ruhl Libre" : "Cinzel";
      text(c, p.title, CX, CY - 40, 400, 290, fam, { fill: goldGrad(c, CY - 40, 290), spacing: 16 });
      text(c, (p.en ?? "").toUpperCase(), CX, CY + 130, 400, 64, "Cinzel", { fill: goldGrad(c, CY + 130, 64), spacing: 30 });
      text(c, p.sub, CX, CY + 230, 400, 56, "Heebo", { fill: goldGrad(c, CY + 230, 56), spacing: 20 });
    },
  },
  {
    id: "cover-frame-year",
    cat: "covers",
    name: "כריכה עם מסגרת ושנה",
    color: "#3e3029",
    accent: "#8a6f58",
    draw(c, p) {
      const w = 1500;
      const h = 1000;
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 6;
      c.strokeRect(CX - w / 2, CY - h / 2, w, h);
      c.lineWidth = 2;
      c.strokeRect(CX - w / 2 + 30, CY - h / 2 + 30, w - 60, h - 60);
      c.restore();
      text(c, (p.en ?? "").toUpperCase(), CX, CY - 300, 400, 54, "Montserrat", { fill: p.accent, spacing: 30, maxW: w - 200 });
      const f = handFont(p.title, "Sacramento");
      text(c, p.title, CX, CY - 60, hasHe(p.title) ? 400 : f.weight, 260, hasHe(p.title) ? "Frank Ruhl Libre" : f.family, { fill: p.color, maxW: w - 220 });
      diamond(c, CX, CY + 130, 14, p.accent);
      line(c, CX - 240, CY + 130, CX - 40, CY + 130, p.accent, 3);
      line(c, CX + 40, CY + 130, CX + 240, CY + 130, p.accent, 3);
      text(c, p.sub, CX, CY + 250, 400, 70, "Heebo", { fill: p.color, spacing: 18, maxW: w - 220 });
    },
  },
  {
    id: "cover-script-over",
    cat: "covers",
    name: "כריכה: כתב יד על אותיות דקות",
    color: "#3e3029",
    accent: "#b98a8a",
    draw(c, p) {
      const word = ((p.en ?? "") || "ALBUM").toUpperCase();
      text(c, word, CX, CY - 40, 200, 380, "Josefin Sans", { fill: p.color, spacing: 60, alpha: 0.85 });
      const f = handFont(p.title, "Sacramento");
      text(c, p.title, CX + 40, CY + 60, f.weight, hasHe(p.title) ? 380 : 260, f.family, { fill: p.accent, rotate: -0.06 });
      text(c, p.sub, CX, CY + 300, 400, 60, "Heebo", { fill: p.color, spacing: 20 });
    },
  },
  {
    id: "cover-vertical-name",
    cat: "covers",
    name: "כריכה: שם גדול ושורה מתחת",
    color: "#2b2b2b",
    accent: "#a18266",
    draw(c, p) {
      const fam = hasHe(p.title) ? "Heebo" : "Montserrat";
      text(c, hasHe(p.title) ? p.title : p.title.toUpperCase(), CX, CY - 60, 800, 360, fam, { fill: p.color, spacing: 24 });
      text(c, p.sub, CX, CY + 160, 300, 80, hasHe(p.sub) ? "Heebo" : "Josefin Sans", { fill: p.accent, spacing: 30 });
      text(c, (p.en ?? "").toUpperCase(), CX, CY + 270, 400, 50, "Montserrat", { fill: p.accent, spacing: 30 });
    },
  },
];

CAPTION_STYLES.push(...EXTRA_STYLES);

// ---------- font files loaded from the owner's computer (kept in this browser only) ----------

const FONT_DB = "sb-caption-fonts";
function openFontDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(FONT_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Family name from a font file name: "Ploni-Yad Bold.ttf" -> "Ploni Yad Bold". */
export function familyFromFileName(name: string) {
  return name.replace(/\.(ttf|otf|woff2?|ttc)$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

async function registerFontData(family: string, data: ArrayBuffer): Promise<FontEntry | null> {
  try {
    const face = new FontFace(family, data);
    await face.load();
    document.fonts.add(face);
    const d = detectFont(family);
    if (!d) return null;
    return { ...d, script: d.script || SCRIPT_RE.test(family) };
  } catch {
    return null;
  }
}

/** Loads font files the owner picked (TTF / OTF / WOFF), registers them and keeps them in IndexedDB for next time. */
export async function addFontFiles(files: File[]): Promise<{ added: FontEntry[]; failed: string[] }> {
  const added: FontEntry[] = [];
  const failed: string[] = [];
  let db: IDBDatabase | null = null;
  try {
    db = await openFontDb();
  } catch {
    db = null;
  }
  for (const f of files) {
    const family = familyFromFileName(f.name);
    if (!family) continue;
    const data = await f.arrayBuffer();
    const entry = await registerFontData(family, data);
    if (!entry) {
      failed.push(f.name);
      continue;
    }
    added.push(entry);
    if (db) {
      try {
        db.transaction("files", "readwrite").objectStore("files").put(data, family);
      } catch {
        // storage full or blocked: the font still works until the page is closed
      }
    }
  }
  return { added, failed };
}

/** Registers again the font files saved in this browser (call once when the page opens). */
export async function restoreSavedFontFiles(): Promise<FontEntry[]> {
  let db: IDBDatabase;
  try {
    db = await openFontDb();
  } catch {
    return [];
  }
  const entries: Array<[string, ArrayBuffer]> = await new Promise((resolve) => {
    const out: Array<[string, ArrayBuffer]> = [];
    try {
      const req = db.transaction("files").objectStore("files").openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return resolve(out);
        out.push([String(cur.key), cur.value as ArrayBuffer]);
        cur.continue();
      };
      req.onerror = () => resolve(out);
    } catch {
      resolve(out);
    }
  });
  const res: FontEntry[] = [];
  for (const [family, data] of entries) {
    const e = await registerFontData(family, data);
    if (e) res.push(e);
  }
  return res;
}

export async function removeSavedFontFile(family: string) {
  try {
    const db = await openFontDb();
    db.transaction("files", "readwrite").objectStore("files").delete(family);
  } catch {
    // ignore
  }
}

// ---------- more from the owner's examples (2026-12-02, second batch) ----------
// "Tamar 11.09.2026": script name between berry sprigs, date in round letters; pink birth card with the same header;
// "משה דניאל": handwritten name with a symmetric berry ornament under it; "Miri": script name, small leaf, "כ׳ תשרי תשפ״ז | 01/10/2026";
// daisies on a stem; a thin-script English poem with a lavender sprig in a thin double frame.

function dualDateLine(p: CaptionParams) {
  const iso = (p.birthDate ?? "").trim();
  if (!iso) return p.sub;
  return [captionHebrewDate(iso), gregorianDots(iso).replace(/\./g, "/")].filter(Boolean).join("  |  ");
}

const BATCH2_STYLES: CaptionStyle[] = [
  {
    id: "insp-name-date-berries",
    cat: "inspo",
    name: "שם עם ענפי פירות ותאריך (Tamar)",
    color: "#8a6f5c",
    accent: "#8a6f5c",
    draw(c, p) {
      // like the example: an even (monoline) medium-weight script = Sacramento thickened with a stroke of the same colour
      const he = hasHe(p.title);
      const t = text(c, p.title, CX, CY - 60, he ? 300 : 400, 360, he ? (curHeHand || "Frank Ruhl Libre") : "Sacramento", { fill: p.color, stroke: he ? undefined : p.color, strokeW: 7, maxW: 1800 });
      const sz = t.size || 360;
      berrySprig(c, CX - t.w / 2 - sz * 0.08, CY - 60 + sz * 0.08, -1, p.accent, sz * 0.42);
      berrySprig(c, CX + t.w / 2 + sz * 0.08, CY - 60 + sz * 0.08, 1, p.accent, sz * 0.42);
      text(c, birthDateLine(p), CX, CY - 60 + sz * 0.5, 500, 68, "Varela Round", { fill: p.color, spacing: 4, maxW: 2200 });
    },
  },
  {
    id: "insp-name-ornament-below",
    cat: "inspo",
    name: "שם בכתב יד וקישוט פירות מתחת",
    color: "#ffffff",
    accent: "#ffffff",
    draw(c, p) {
      const f = handFont(p.title, "Sacramento");
      const t = text(c, p.title, CX, CY - 80, f.weight, 300, f.family, { fill: p.color, maxW: 2000 });
      berryOrnament(c, CX, CY - 80 + (t.size || 300) * 0.62, p.accent, 170);
      text(c, p.sub, CX, CY + 230, 400, 56, "Heebo", { fill: p.color, spacing: 12 });
    },
  },
  {
    id: "insp-name-leaf-dualdate",
    cat: "inspo",
    name: "שם, עלה קטן ותאריך עברי | לועזי (Miri)",
    color: "#ffffff",
    accent: "#ffffff",
    draw(c, p) {
      const nf = nameFont(p.title, "Great Vibes");
      const fam = hasHe(p.title) ? (curHeHand || nf.family) : nf.family;
      const t = text(c, p.title, CX, CY - 60, hasHe(p.title) ? 300 : nf.weight, 380, fam, { fill: p.color, maxW: 1800 });
      const sz = t.size || 380;
      // a small leafy sprig rising from the top corner where the name ends
      c.save();
      c.translate(CX + t.w / 2 + 10, CY - 60 - sz * 0.25);
      c.rotate(-0.9);
      leafSprig(c, 0, 0, 1, p.accent, sz * 0.38);
      c.restore();
      text(c, dualDateLine(p), CX, CY - 60 + sz * 0.62, 400, 64, "Heebo", { fill: p.color, maxW: 2400 });
    },
  },
  {
    id: "insp-daisies",
    cat: "leafheart",
    name: "ענף חרציות",
    color: "#4a4a40",
    accent: "#7f9a5e",
    draw(c, p) {
      daisyBranch(c, CX - 1380, CY + 120, 1, 1000);
      text(c, p.title, CX + 300, CY - 40, 400, 220, hasHe(p.title) ? "Frank Ruhl Libre" : "Sacramento", { fill: p.color, maxW: 1500 });
      text(c, p.sub, CX + 300, CY + 130, 400, 64, "Heebo", { fill: p.color, spacing: 14, maxW: 1400 });
    },
  },
  {
    id: "insp-poem-lavender",
    cat: "inspo",
    name: "שיר בכתב יד דק עם לבנדר ומסגרת",
    color: "#2f2f2f",
    accent: "#2f2f2f",
    draw(c, p) {
      // thin double frame (two offset rectangles), poem lines in a thin script, lavender under them
      c.save();
      c.strokeStyle = p.accent;
      c.lineWidth = 3;
      c.strokeRect(CX - 720, CY - 560, 1440, 1180);
      c.strokeRect(CX - 560, CY - 660, 1120, 1280);
      c.restore();
      const lines = poemLines(p);
      const rows = lines.length ? lines : [p.title].filter(Boolean);
      const lh = Math.min(140, 680 / Math.max(rows.length, 1));
      let yy = CY - 470 + lh / 2;
      for (const row of rows) {
        const f = handFont(row, "Monsieur La Doulaise");
        text(c, row, CX, yy, f.weight, lh * (hasHe(row) ? 0.85 : 1.05), f.family, { fill: p.color, maxW: 1000 });
        yy += lh;
      }
      lavender(c, CX, CY + 560, p.accent, 220);
    },
  },
  {
    id: "birth-columns-berries",
    cat: "birth",
    name: "פרטי לידה עם ענפי פירות (Tamar)",
    color: "#fbf3ea",
    accent: "#fbf3ea",
    draw(c, p) {
      const bottom = birthHeader(c, p, CY - 400, p.color, p.accent, "Great Vibes", 300, true);
      const items = birthItems(p);
      if (!items.length) return;
      const colW = 360;
      const w = colW * items.length;
      const top = Math.max(CY - 50, bottom + 60);
      line(c, CX - w / 2 - 20, top, CX + w / 2 + 20, top, p.accent, 6);
      items.forEach((it, i) => {
        const x = CX + w / 2 - colW / 2 - i * colW;
        birthIcon(c, it.icon, x, top + 120, 70, p.accent);
        text(c, it.value, x, top + 240, 500, 66, "Varela Round", { fill: p.color, maxW: colW - 30 });
        if (i < items.length - 1) line(c, x - colW / 2, top, x - colW / 2, top + 320, p.accent, 6);
      });
    },
  },
];

CAPTION_STYLES.push(...BATCH2_STYLES);
