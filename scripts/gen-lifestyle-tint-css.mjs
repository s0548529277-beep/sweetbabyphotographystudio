#!/usr/bin/env node
// Generates src/components/lifestyle/lifestyle-tint.generated.css, the "gentle lifestyle tint" of the studio site.
//
// WHY A GENERATOR: the site hard-codes its brand colours in Tailwind classes (text-[#2d3d2b], bg-[#f8ede4]/60, hover:bg-[#6b8a63] ...),
// so changing the CSS variables alone cannot recolour most of the pages. Tailwind compiles every such class to a plain rule, so this
// script reads the COMPILED stylesheet, finds every rule that uses one of the brand colours below (as #hex, 8-digit hex, rgb() or the
// oklab() that Tailwind produces for "/NN" opacity classes), and writes a copy of that rule with the colour moved a small step
// (STRENGTH) towards the matching colour of the photographer site. Every copy is switched on only by the class "ls-tint" on <html>
// (:where() keeps the specificity of the original, so hover / responsive / group variants keep working) and sits at the END of the
// same "utilities" layer, so the cascade between utilities is unchanged. Photos and videos are never touched.
//
// USAGE (from the repo root):
//   1. have the compiled CSS: either `npx vite dev --port 5314` (the script reads http://127.0.0.1:5314/src/styles.css?direct)
//      or a build (`npx vite build`, the script reads the biggest .css in .output/public/assets or dist/client/assets)
//   2. node scripts/gen-lifestyle-tint-css.mjs [--strength 0.35] [--url http://127.0.0.1:5314/src/styles.css?direct] [--css path/to/compiled.css]
//   3. commit src/components/lifestyle/lifestyle-tint.generated.css
// Re-run it after adding new classes that use the brand colours (a class that is not in the generated file is simply not tinted).
import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";

const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};

/** How far each colour moves towards its target: 0 = nothing, 1 = fully the photographer colour. Keep it small. */
const STRENGTH = Number(arg("--strength", "0.4"));

/** Brand colour of the studio site -> the colour of the photographer site it moves towards. */
const COLOR_MAP = [
  { from: "#2d3d2b", to: "#3e3029", note: "forest ink -> warm brown ink" },
  { from: "#4a5a48", to: "#5a4d44", note: "soft ink" },
  { from: "#1f2d1d", to: "#2e231f", note: "dark forest (hover)" },
  { from: "#1f2b1e", to: "#2e231f", note: "dark forest" },
  { from: "#f8ede4", to: "#f5efe8", note: "cream -> canvas" },
  { from: "#f5d5cf", to: "#ede0d6", note: "blush -> sand" },
  { from: "#eef4ea", to: "#f2ece4", note: "pale sage -> pale sand" },
  { from: "#a8c4a2", to: "#c9b09d", note: "sage -> light clay" },
  { from: "#6b8a63", to: "#9c6f5e", note: "deep sage -> clay accent" },
  { from: "#efe2d5", to: "#ede0d6", note: "muted surface -> sand" },
];

/** The CSS variables of :root (src/styles.css) that hold brand colours; they are moved the same way, so components built on the tokens follow. */
const TOKENS = {
  "--cream": "#f8ede4",
  "--bone": "#f5d5cf",
  "--sand": "#a8c4a2",
  "--sand-deep": "#6b8a63",
  "--ink": "#2d3d2b",
  "--ink-soft": "#4a5a48",
  "--background": "#f8ede4",
  "--foreground": "#2d3d2b",
  "--card-foreground": "#2d3d2b",
  "--popover-foreground": "#2d3d2b",
  "--primary": "#2d3d2b",
  "--primary-foreground": "#f8ede4",
  "--secondary": "#f5d5cf",
  "--secondary-foreground": "#2d3d2b",
  "--muted": "#efe2d5",
  "--accent": "#a8c4a2",
  "--accent-foreground": "#2d3d2b",
  "--ring": "#2d3d2b",
};

// ---------- colour maths (sRGB <-> OKLab) ----------
const hexToRgb = (h) => {
  const s = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};
const toLin = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLin = (c) => {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(v * 255)));
};
const rgbToOklab = ([r, g, b]) => {
  const [lr, lg, lb] = [r, g, b].map(toLin);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const oklabToRgb = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
};
const rgbToHex = (rgb) => "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");

const mixed = COLOR_MAP.map((c) => {
  const a = rgbToOklab(hexToRgb(c.from));
  const b = rgbToOklab(hexToRgb(c.to));
  const lab = a.map((v, i) => v + (b[i] - v) * STRENGTH);
  return { ...c, srcRgb: hexToRgb(c.from), srcLab: a, newLab: lab, newHex: rgbToHex(oklabToRgb(lab)) };
});

const fmt = (n) => {
  const s = Number(n.toFixed(6)).toString();
  return s.replace(/^(-?)0\./, "$1.");
};

/** Returns the value with every brand colour replaced, or null when nothing changed. */
function mapValue(value) {
  let changed = false;
  let out = value;
  // #rrggbb and #rrggbbaa
  out = out.replace(/#([0-9a-f]{6})([0-9a-f]{2})?\b/gi, (full, rgb, alpha) => {
    const hit = mixed.find((c) => c.from.slice(1).toLowerCase() === rgb.toLowerCase());
    if (!hit) return full;
    changed = true;
    return hit.newHex + (alpha ?? "");
  });
  // oklab(L% a b / alpha) as written by Tailwind for the "/NN" opacity classes
  out = out.replace(/oklab\(\s*(-?[\d.]+)%\s+(-?[\d.]*)\s+(-?[\d.]*)(\s*\/\s*[\d.%]+)?\s*\)/gi, (full, L, a, b, alpha) => {
    const lab = [Number(L) / 100, Number(a), Number(b)];
    const hit = mixed.find((c) => Math.abs(c.srcLab[0] - lab[0]) < 0.003 && Math.abs(c.srcLab[1] - lab[1]) < 0.003 && Math.abs(c.srcLab[2] - lab[2]) < 0.003);
    if (!hit) return full;
    changed = true;
    return `oklab(${fmt(hit.newLab[0] * 100)}% ${fmt(hit.newLab[1])} ${fmt(hit.newLab[2])}${alpha ?? ""})`;
  });
  // rgb(r g b / a) and rgba(r, g, b, a)
  out = out.replace(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)([^)]*)\)/gi, (full, r, g, b, rest) => {
    const hit = mixed.find((c) => c.srcRgb[0] === +r && c.srcRgb[1] === +g && c.srcRgb[2] === +b);
    if (!hit) return full;
    changed = true;
    const [nr, ng, nb] = hexToRgb(hit.newHex);
    return `rgb(${nr} ${ng} ${nb}${rest.replace(/^\s*,\s*/, " / ")})`;
  });
  return changed ? out : null;
}

/** The switch: class "ls-tint" on <html>. High-contrast mode of the accessibility toolbar turns the tint off. :where() adds no specificity. */
const SWITCH = "html.ls-tint:not(.a11y-high-contrast)";
const PREFIX = `:where(${SWITCH}) `;

/** Clones a node keeping only the declarations (and nested rules) whose colour changed. Returns null when nothing is left. */
function convert(node) {
  if (node.type === "decl") {
    const v = mapValue(node.value);
    return v === null ? null : postcss.decl({ prop: node.prop, value: v, important: node.important });
  }
  if (node.type === "rule" || node.type === "atrule") {
    // never copy what this script produced earlier (the compiled stylesheet already contains the previous generated file)
    if (node.type === "rule" && node.selector.includes("ls-tint")) return null;
    if (node.type === "atrule" && !node.nodes) return null;
    if (node.type === "atrule" && /^(keyframes|font-face|property|-webkit-keyframes)$/i.test(node.name)) return null;
    const kids = (node.nodes ?? []).map(convert).filter(Boolean);
    if (!kids.length) return null;
    const clone = node.type === "rule" ? postcss.rule({ selector: node.selector }) : postcss.atRule({ name: node.name, params: node.params });
    kids.forEach((k) => clone.append(k));
    return clone;
  }
  return null;
}

function prefixSelectors(rule, topLevel) {
  if (!topLevel) return;
  rule.selectors = rule.selectors.map((s) => PREFIX + s.trim());
}

function load() {
  const cssPath = arg("--css", "");
  if (cssPath) return fs.readFileSync(cssPath, "utf8");
  for (const dir of [".output/public/assets", "dist/client/assets", "dist/assets"]) {
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".css")).map((f) => path.join(dir, f));
    if (files.length && !args.includes("--url")) {
      files.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size);
      return fs.readFileSync(files[0], "utf8");
    }
  }
  return null;
}

let css = load();
if (css === null) {
  const url = arg("--url", "http://127.0.0.1:5314/src/styles.css?direct");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`cannot read ${url}: ${res.status}`);
  css = await res.text();
}

const root = postcss.parse(css);
const out = postcss.root();
let count = 0;

// Only the utilities (and components) layers carry the hard-coded colours; everything is re-emitted at the end of "utilities".
const layerBody = postcss.atRule({ name: "layer", params: "utilities" });
root.walkAtRules("layer", (layer) => {
  if (!/^(utilities|components)$/.test(layer.params.trim())) return;
  for (const child of layer.nodes ?? []) {
    const c = convert(child);
    if (!c) continue;
    // the selector prefix goes on every rule that sits directly in the layer or inside an @media / @supports / @container wrapper
    const prefixDeep = (n) => {
      if (n.type === "rule") {
        prefixSelectors(n, true);
        count++;
      } else if (n.type === "atrule") n.each(prefixDeep);
    };
    prefixDeep(c);
    layerBody.append(c);
  }
});
out.append(layerBody);

const table = mixed.map((c) => `   ${c.from} -> ${c.newHex}  (target ${c.to}, ${c.note})`).join("\n");
const header = `/* GENERATED by scripts/gen-lifestyle-tint-css.mjs, do not edit by hand.
   Gentle "lifestyle" tint of the studio site (strength ${STRENGTH}): every colour rule that uses a brand colour of the studio gets a copy
   that moves the colour a little towards the photographer site's palette. Active only while <html> has the class "ls-tint"
   (set by src/components/lifestyle/LifestyleTint.tsx when the options center says so), never in print and not in high-contrast
   mode. ${count} rules.
${table}
*/
`;
const tokenBlock = `${SWITCH} {\n${Object.entries(TOKENS)
  .map(([name, hex]) => `  ${name}: ${mixed.find((c) => c.from === hex).newHex};`)
  .join("\n")}\n}\n`;
const target = "src/components/lifestyle/lifestyle-tint.generated.css";
// Everything sits inside @media screen: print / PDF of a page always uses the original colours.
fs.writeFileSync(target, header + "@media screen {\n" + tokenBlock + out.toString() + "\n}\n");
console.log(`wrote ${target}: ${count} rules, ${(fs.statSync(target).size / 1024).toFixed(1)} KB`);
console.log(table);
