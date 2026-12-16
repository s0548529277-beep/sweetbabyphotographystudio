// Draws the WhatsApp price-list pictures: public/whatsapp-price-lists/<id>.png (1080 px wide) + manifest.json.
// Run: bun scripts/render-price-list-images.ts            (all seven)
//      bun scripts/render-price-list-images.ts newborn    (only some ids)
//
// How: serves public/ on a local port (so the photos and the Tel Aviv / Rubik fonts of the site load without any network), opens the
// HTML of src/lib/price-list-image-html.ts in headless Chrome (Playwright) and takes a full-page screenshot at 1080 px.
// Needs Playwright and a Chrome: PLAYWRIGHT_MODULE (path to the playwright package, default: the global install) and CHROME_PATH
// (default /usr/bin/google-chrome). Neither is a dependency of the site.
import { mkdirSync, statSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { buildPriceListImageHtml, PRICE_LIST_IMAGE_WIDTH } from "../src/lib/price-list-image-html";
import {
  PRICE_LIST_IMAGE_EXT,
  PRICE_LIST_IMAGE_IDS,
  PRICE_LIST_IMAGE_TEMPLATE_VERSION,
  priceListFingerprint,
  priceListImagePath,
  type PriceListImageId,
  type PriceListImageManifest,
} from "../src/lib/price-list-images";

const PUBLIC = join(import.meta.dir, "..", "public");
const OUT_DIR = join(PUBLIC, "whatsapp-price-lists");
const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".woff2": "font/woff2", ".html": "text/html; charset=utf-8" };

const wanted = process.argv.slice(2);
const ids = (wanted.length ? wanted : PRICE_LIST_IMAGE_IDS) as PriceListImageId[];
for (const id of ids) if (!PRICE_LIST_IMAGE_IDS.includes(id)) throw new Error(`unknown price list: ${id}`);

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "/opt/npm-tools/node_modules/playwright");

const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/__page/")) {
      const id = url.pathname.slice("/__page/".length) as PriceListImageId;
      return new Response(buildPriceListImageHtml(id), { headers: { "content-type": MIME[".html"] } });
    }
    const file = normalize(join(PUBLIC, decodeURIComponent(url.pathname)));
    if (!file.startsWith(PUBLIC) || !existsSync(file) || !statSync(file).isFile()) return new Response("not found", { status: 404 });
    return new Response(Bun.file(file), { headers: { "content-type": MIME[extname(file)] ?? "application/octet-stream" } });
  },
});
const origin = `http://127.0.0.1:${server.port}`;

mkdirSync(OUT_DIR, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
try {
  for (const id of ids) {
    const page = await browser.newPage({ viewport: { width: PRICE_LIST_IMAGE_WIDTH, height: 1200 }, deviceScaleFactor: 1 });
    const failed: string[] = [];
    page.on("requestfailed", (r: { url(): string }) => failed.push(r.url()));
    page.on("response", (r: { status(): number; url(): string }) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`));
    // The page HTML has no base: photos / fonts are root-relative paths of the local server.
    await page.goto(`${origin}/__page/${id}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => Array.from(document.images).every((i) => i.complete && i.naturalWidth > 0));
    const height: number = await page.evaluate(() => document.documentElement.scrollHeight);
    const buf: Buffer = await page.screenshot({ fullPage: true, type: PRICE_LIST_IMAGE_EXT === "png" ? "png" : "jpeg", ...(PRICE_LIST_IMAGE_EXT === "png" ? {} : { quality: 92 }) });
    const file = join(PUBLIC, priceListImagePath(id));
    writeFileSync(file, buf);
    console.log(`${id}: ${PRICE_LIST_IMAGE_WIDTH}x${height}  ${(buf.length / 1024).toFixed(0)} KB  -> ${priceListImagePath(id)}${failed.length ? `  FAILED: ${failed.join(", ")}` : ""}`);
    if (failed.length) process.exitCode = 1;
    await page.close();
  }
} finally {
  await browser.close();
  server.stop(true);
}

// manifest.json: the fingerprint of everything that was drawn (price-list-images.test.ts compares it with the current one).
const manifestPath = join(OUT_DIR, "manifest.json");
const manifest: PriceListImageManifest = existsSync(manifestPath)
  ? JSON.parse(readFileSync(manifestPath, "utf8"))
  : { template: PRICE_LIST_IMAGE_TEMPLATE_VERSION, images: {} };
manifest.template = PRICE_LIST_IMAGE_TEMPLATE_VERSION;
for (const id of ids) manifest.images[id] = { file: priceListImagePath(id).split("/").pop()!, fingerprint: priceListFingerprint(id) };
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log("manifest.json updated");
