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

export type CaptionParams = { title: string; sub: string; color: string; accent: string };

export type CaptionCategory = { id: string; label: string };

export const CAPTION_CATEGORIES: CaptionCategory[] = [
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
  draw: (c: CanvasRenderingContext2D, p: CaptionParams) => void;
};

/** Google Fonts with Hebrew used by the styles (loaded only on the captions page). */
export const CAPTION_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@300;500;700&family=Bellefair&family=Heebo:wght@200;400;800;900&family=Rubik:wght@400;700;900&family=Suez+One&family=Secular+One&family=Amatic+SC:wght@700&family=Karantina:wght@400;700&family=Varela+Round&family=Fredoka:wght@500;700&family=David+Libre:wght@400;700&display=swap";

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
};

function font(weight: number | string, size: number, family: string) {
  return `${weight} ${size}px '${family}', 'Assistant', sans-serif`;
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

function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, weight: number | string, size: number, family: string, o: TextOpts = {}) {
  if (!s) return { w: 0, size };
  const sp = o.spacing ?? 0;
  const sz = fit(c, s, weight, size, family, sp, o.maxW);
  c.save();
  c.font = font(weight, sz, family);
  setSpacing(c, sp * (sz / size));
  c.direction = "rtl";
  c.textAlign = o.align ?? "center";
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
      const size = fit(c, p.title, 700, 300, "Fredoka", 10);
      c.save();
      c.font = font(700, size, "Fredoka");
      setSpacing(c, 10 * (size / 300));
      const total = c.measureText(p.title).width;
      c.restore();
      // Hebrew is right-to-left: the first letter is drawn at the right edge.
      let x = CX + total / 2;
      chars.forEach((ch, i) => {
        c.save();
        c.font = font(700, size, "Fredoka");
        setSpacing(c, 10 * (size / 300));
        const cw = c.measureText(ch).width;
        c.restore();
        const y = CY - 40 + (i % 2 === 0 ? -10 : 12);
        text(c, ch, x - cw / 2, y, 700, size, "Fredoka", {
          fill: palette[i % palette.length],
          stroke: p.color,
          strokeW: 22,
          shadow: { color: "rgba(0,0,0,0.12)", blur: 10, y: 6 },
        });
        x -= cw;
      });
      text(c, p.sub, CX, CY + 180, 700, 90, "Fredoka", { fill: "#7a6a8a", stroke: p.accent, strokeW: 14, spacing: 8 });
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
export function renderCaption(style: CaptionStyle, p: CaptionParams, scale = 1): HTMLCanvasElement {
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
