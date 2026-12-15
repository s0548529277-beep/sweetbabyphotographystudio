// Server-side builder of the one-click price-list mails (owner request 2026-12-14): loads the photo sets and the saved mail design,
// then renders the designed mail from the shared constants. Used by the admin server function (one-click button) and by the
// secret-guarded sample route.
import { buildPriceListMail, cleanDisplayName, photoTopicOf, type PriceListMail, type PriceListTemplateId } from "./price-list-templates";

export async function renderPriceListMail(id: PriceListTemplateId, name?: string | null): Promise<PriceListMail> {
  const [sets, design] = await Promise.all([
    import("./price-list-photos.server").then((m) => m.loadPhotoSets()),
    import("./email-design.server").then((m) => m.readEmailDesign()),
  ]);
  return buildPriceListMail(id, {
    name: cleanDisplayName(name),
    photos: sets.strips[photoTopicOf(id)],
    cardPhotos: { newborn: design.cardPhotos.newborn, outdoor: design.cardPhotos.outdoor, lifestyle: sets.lifestyleCards },
  });
}
