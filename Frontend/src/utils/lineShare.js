import { formatMoney } from "./auctionFormat";
import { getLocationLabel } from "../constants/locations";

// Sharing a listing into a LINE chat or group: LINE's share URL opens the LINE app (or LINE on the
// web) with the message ready to send. The link inside points at /s/…, a page with the listing's own
// preview card (backend post/share.py) that sends people on to the listing.

export function listingShareUrl(id, category, origin = window.location.origin) {
  return `${origin}/s/${category === "equipment" ? "equipment" : "posts"}/${id}`;
}

// The ready-to-send post: title, price and place, then the link.
export function buildLineShareText(t, language, { id, category, title, price, location }, origin) {
  const hasPrice = price != null && price !== "";
  return t("lineShare.message", {
    title,
    price: hasPrice ? formatMoney(price, "TWD", language) : t("lineShare.priceOnRequest"),
    location: location ? getLocationLabel(t, location) : t("lineShare.anywhere"),
    url: listingShareUrl(id, category, origin),
  });
}

export function lineShareHref(text) {
  return `https://line.me/R/share?text=${encodeURIComponent(text)}`;
}
