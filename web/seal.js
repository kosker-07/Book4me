// UI-SEAL-1 (#1188, S1-259): the "Special Offer" seal. The CLIENT NEVER DECIDES IT: it is shown only when the API sent `specialOffer: true` on that
// offer / quote / booking (the server sets it only for products the DMC uploaded itself, only toward that DMC's own sub-agencies).
// The label is the brand term "Special Offer" in all four languages (i18n key seal.specialOffer).
import { t } from "./i18n.js";
export function specialOfferSeal(item) {
  if (item?.specialOffer !== true) return null;
  const seal = document.createElement("span");
  seal.className = "special-offer-seal"; seal.dataset.testid = "special-offer-seal";
  seal.textContent = t("seal.specialOffer");
  return seal;
}
