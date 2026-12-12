import test from "node:test";
import assert from "node:assert/strict";
import { toSiteMediaUrl } from "./media-url";

test("this project's storage URLs go through the site's /media proxy", () => {
  assert.equal(
    toSiteMediaUrl("https://c--7f3ae80d-8585-4972-a43d-424c2a2cc887-prod.lovable.cloud/storage/v1/object/sign/items/whatsapp/a.jpg?token=abc"),
    "/media/sign/items/whatsapp/a.jpg?token=abc",
  );
});

test("a file URL of the photographer project (mirrored WhatsApp message) goes through /media/other", () => {
  assert.equal(
    toSiteMediaUrl(
      "https://c--e8817718-9163-4b31-ac2e-160807ccd75f-prod.lovable.cloud/storage/v1/object/sign/items/whatsapp/a.ogg?token=abc",
    ),
    "/media/other/sign/items/whatsapp/a.ogg?token=abc",
  );
  assert.equal(
    toSiteMediaUrl("https://biwpatdupnwgsqubfjnc.supabase.co/storage/v1/object/sign/items/whatsapp/a.jpg?token=abc"),
    "/media/other/sign/items/whatsapp/a.jpg?token=abc",
  );
});

test("anything that is not a storage URL is returned unchanged", () => {
  assert.equal(toSiteMediaUrl("/catalog-images/101.jpg"), "/catalog-images/101.jpg");
  assert.equal(toSiteMediaUrl(null), null);
});
