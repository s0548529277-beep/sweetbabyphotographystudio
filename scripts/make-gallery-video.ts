// Gallery video for a newborn client (owner request 2026-11-29): a vertical 1080x1920 MP4 for WhatsApp status /
// sending to the client, built from her EDITED photos + the baby's details (name, birth date incl. Hebrew date,
// birth time, weight, hospital). Same look as Michal's status video: cream / brown, pink title bar, slide counter.
//
// Run with bun (needs ffmpeg + the pre-installed Playwright Chromium; fonts are fetched from Google Fonts):
//   bun scripts/make-gallery-video.ts --photos <folder of jpg/png> --details <details.json> --out <video.mp4>
// details.json: { "childName": "...", "birthDate": "2026-11-10", "birthTime": "04:35", "weight": "3.250",
//                 "hospital": "...", "familyName": "...", "maxPhotos": 12, "secondsPerPhoto": 3.2 }
// Every field except childName is optional; missing ones are simply not shown.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve, extname } from "node:path";
import { tmpdir } from "node:os";
import { hebrewDate } from "../src/lib/hebrew-date";

const args = Object.fromEntries(
  process.argv.slice(2).reduce<string[][]>((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1] ?? ""]] : acc), []),
);
if (!args.photos || !args.details || !args.out) {
  console.error("usage: bun scripts/make-gallery-video.ts --photos <dir> --details <details.json> --out <video.mp4>");
  process.exit(1);
}
type Details = { childName: string; birthDate?: string; birthTime?: string; weight?: string; hospital?: string; familyName?: string; maxPhotos?: number; secondsPerPhoto?: number };
const d: Details = JSON.parse(readFileSync(args.details, "utf8"));
if (!d.childName?.trim()) throw new Error("details.json needs childName");

const W = 1080, H = 1920, FPS = 30;
const PER = d.secondsPerPhoto ?? 3.2; // seconds a photo slide stays
const FADE = 0.6;
const work = join(args.work || tmpdir(), `gallery-video-${Date.now()}`);
mkdirSync(work, { recursive: true });
const repo = resolve(import.meta.dir, "..");

// ---- photos
const photos = readdirSync(args.photos)
  .filter((f) => /\.(jpe?g|png|webp)$/i.test(extname(f)))
  .sort()
  .slice(0, d.maxPhotos ?? 12)
  .map((f) => resolve(args.photos, f));
if (!photos.length) throw new Error("no photos found in " + args.photos);

// ---- fonts (Google Fonts CSS -> local files, embedded as data URIs so Chromium needs no network)
function fontCss(): string {
  const css = execFileSync("curl", ["-sS", "-A", "Mozilla/5.0 (X11; Linux x86_64) Chrome/120", "https://fonts.googleapis.com/css2?family=Heebo:wght@300;500;800&family=Great+Vibes&display=swap"], { encoding: "utf8" });
  return css.replace(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/g, (_m, u) => {
    const buf = execFileSync("curl", ["-sS", u]);
    return `url(data:font/ttf;base64,${buf.toString("base64")})`;
  });
}
const FONTS = fontCss();
const dataUri = (p: string) => `data:image/${/png$/i.test(p) ? "png" : "jpeg"};base64,${readFileSync(p).toString("base64")}`;
const WORDMARK = dataUri(join(repo, "public/email/michal-wordmark.png"));
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

const greg = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.${iso.slice(0, 4)}` : "");
const total = photos.length;

const base = `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>${FONTS}
*{box-sizing:border-box;margin:0;padding:0}
body{width:${W}px;height:${H}px;overflow:hidden;font-family:Heebo,sans-serif;color:#3e3029;background:#f7f3ee}
.top{position:absolute;top:70px;left:0;right:0;display:flex;justify-content:center;gap:16px;align-items:center}
.pill{background:#fff;border-radius:40px;padding:10px 30px;box-shadow:0 4px 14px rgba(0,0,0,.12)}
.pill img{height:30px;display:block}
.count{background:#3e3029;color:#fff;border-radius:40px;padding:10px 24px;font-size:30px;letter-spacing:3px;font-weight:500;direction:ltr}
.bar{position:absolute;left:-30px;right:-30px;background:#bf3860;color:#fff;text-align:center;font-weight:800;transform:rotate(-3deg);box-shadow:0 10px 26px rgba(0,0,0,.18)}
.sub{position:absolute;left:0;right:0;display:flex;justify-content:center}
.sub span{background:#fff;border-radius:40px;padding:14px 40px;font-size:36px;font-weight:500;box-shadow:0 4px 14px rgba(0,0,0,.12)}
.script{font-family:'Great Vibes',cursive;color:#a18266}
</style></head><body>`;

function photoSlide(p: string, i: number): string {
  return `${base}<div style="position:absolute;inset:0;background:url(${dataUri(p)}) center/cover"></div>
<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.18) 0%,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 70%,rgba(0,0,0,.25) 100%)"></div>
<div class="top"><div class="pill"><img src="${WORDMARK}"></div><div class="count">${String(i + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}</div></div>
<div class="bar" style="bottom:210px;padding:26px 0;font-size:84px">${esc(d.childName)}</div>
<div class="sub" style="bottom:110px"><span>${esc(d.familyName ? `משפחת ${d.familyName}` : "רגעים ראשונים")}</span></div>
</body></html>`;
}

function introSlide(): string {
  const cover = photos[0];
  return `${base}<div style="position:absolute;inset:0;background:url(${dataUri(cover)}) center/cover;filter:blur(2px) brightness(.9)"></div>
<div style="position:absolute;inset:0;background:rgba(247,243,238,.55)"></div>
<div style="position:absolute;top:330px;left:0;right:0;text-align:center"><img src="${WORDMARK}" style="width:720px;height:auto"></div>
<div class="script" style="position:absolute;top:560px;left:0;right:0;text-align:center;font-size:150px;direction:ltr">Welcome</div>
<div style="position:absolute;top:760px;left:0;right:0;text-align:center;font-size:60px;font-weight:300;color:#4a2f26">ברוך הבא לעולם</div>
<div class="bar" style="top:900px;padding:34px 0;font-size:120px">${esc(d.childName)}</div>
</body></html>`;
}

function detailsSlide(): string {
  const rows: [string, string][] = [];
  if (d.birthDate) rows.push(["תאריך לידה", `${greg(d.birthDate)}`]);
  if (d.birthDate) rows.push(["תאריך עברי", hebrewDate(d.birthDate)]);
  if (d.birthTime) rows.push(["שעת לידה", d.birthTime]);
  if (d.weight) rows.push(["משקל", `${d.weight} ק״ג`]);
  if (d.hospital) rows.push(["נולד ב", d.hospital]);
  const photo = photos[Math.min(1, photos.length - 1)];
  return `${base}<div style="position:absolute;inset:0;background:repeating-linear-gradient(135deg,#a18266 0 70px,#94755b 70px 140px)"></div>
<div class="top"><div class="pill"><img src="${WORDMARK}"></div></div>
<div style="position:absolute;top:190px;left:90px;right:90px;height:720px;border:14px solid #fff;border-radius:26px;background:url(${dataUri(photo)}) center/cover;box-shadow:0 14px 34px rgba(0,0,0,.28);transform:rotate(-2deg)"></div>
<div style="position:absolute;top:980px;left:80px;right:80px;background:#f7f3ee;border-radius:30px;padding:50px 56px;box-shadow:0 14px 34px rgba(0,0,0,.25)">
  <div style="text-align:center;font-size:80px;font-weight:800;color:#bf3860;margin-bottom:26px">${esc(d.childName)}</div>
  ${rows.map(([k, v]) => `<div style="display:flex;justify-content:space-between;font-size:44px;padding:16px 0;border-top:2px solid #e3d6c4"><span style="color:#7a6a5c;font-weight:300">${esc(k)}</span><span style="font-weight:800" ${/^[\d.:\s]+$/.test(v) ? 'dir="ltr"' : ""}>${esc(v)}</span></div>`).join("")}
</div></body></html>`;
}

function outroSlide(): string {
  return `${base}<div style="position:absolute;inset:0;background:repeating-conic-gradient(from 0deg at 50% 42%,#f7f3ee 0 8deg,#efe4d3 8deg 16deg)"></div>
<div class="script" style="position:absolute;top:520px;left:0;right:0;text-align:center;font-size:190px;direction:ltr">michal</div>
<div style="position:absolute;top:800px;left:0;right:0;text-align:center;font-size:44px;color:#4a2f26;font-weight:500">ניו בורן · גיל שנה · חוץ · משפחה</div>
<div class="bar" style="top:960px;padding:30px 0;font-size:70px">מזל טוב ל${esc(d.childName)}</div>
<div class="sub" style="top:1260px"><span style="background:#a18266;color:#fff" dir="ltr">michalsiboni.co.il</span></div>
</body></html>`;
}

// ---- render slides to PNG
const { chromium } = await import("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const slides: { png: string; secs: number; zoom: boolean }[] = [];
async function shot(html: string, name: string, secs: number, zoom: boolean) {
  const f = join(work, `${name}.html`);
  writeFileSync(f, html);
  await page.goto(`file://${f}`);
  await page.evaluate(() => (document as any).fonts.ready);
  const png = join(work, `${name}.png`);
  await page.screenshot({ path: png });
  slides.push({ png, secs, zoom });
}
await shot(introSlide(), "00-intro", 3.2, true);
await shot(detailsSlide(), "01-details", 4.2, false);
for (let i = 0; i < photos.length; i++) await shot(photoSlide(photos[i], i), `p${String(i).padStart(2, "0")}`, PER, true);
await shot(outroSlide(), "99-outro", 3.4, false);
await browser.close();

// ---- each slide -> short clip (slow zoom on photo slides), then crossfade them together
const clips: string[] = [];
for (const [i, s] of slides.entries()) {
  const out = join(work, `c${String(i).padStart(2, "0")}.mp4`);
  const frames = Math.round(s.secs * FPS);
  const vf = s.zoom
    ? `scale=${W * 2}:${H * 2},zoompan=z='min(1+0.0009*on,1.08)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${FPS},format=yuv420p`
    : `scale=${W}:${H},format=yuv420p`;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-i", s.png, "-t", String(s.secs), "-r", String(FPS), "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
  clips.push(out);
}
let filter = "";
let last = "[0:v]";
let offset = 0;
for (let i = 1; i < clips.length; i++) {
  offset += slides[i - 1].secs - FADE;
  const label = i === clips.length - 1 ? "[v]" : `[x${i}]`;
  filter += `${last}[${i}:v]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(2)}${label};`;
  last = label;
}
const inputs = clips.flatMap((c) => ["-i", c]);
const music = args.music && existsSync(args.music) ? ["-i", args.music] : [];
const totalSecs = offset + slides[slides.length - 1].secs;
const audioMap = music.length ? ["-map", `${clips.length}:a`, "-af", `afade=t=out:st=${(totalSecs - 2).toFixed(1)}:d=2`, "-shortest", "-c:a", "aac", "-b:a", "128k"] : [];
execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, ...music, "-filter_complex", filter.replace(/;$/, ""), "-map", "[v]", ...audioMap, "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", resolve(args.out)]);
console.log(`ok: ${resolve(args.out)} (${slides.length} slides, ~${totalSecs.toFixed(1)}s)`);
