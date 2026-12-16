// Writes public/whatsapp-price-lists/manifest.json from the current fingerprints (also done by render-price-list-images.ts).
// Run: bun scripts/write-price-list-manifest.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { PRICE_LIST_IMAGE_IDS, PRICE_LIST_IMAGE_TEMPLATE_VERSION, priceListFingerprint, priceListImagePath, type PriceListImageManifest } from "../src/lib/price-list-images";

const manifest: PriceListImageManifest = { template: PRICE_LIST_IMAGE_TEMPLATE_VERSION, images: {} };
for (const id of PRICE_LIST_IMAGE_IDS) {
  manifest.images[id] = { file: priceListImagePath(id).split("/").pop()!, fingerprint: priceListFingerprint(id) };
}
mkdirSync("public/whatsapp-price-lists", { recursive: true });
writeFileSync("public/whatsapp-price-lists/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log("wrote public/whatsapp-price-lists/manifest.json");
