// Short shop links: reptilian.app/@name opens a seller's shop page (App.jsx). The LINE share goes
// through /s/shops/<name> instead, a backend page whose preview card shows the shop (backend shop/share.py).

export function shopPath(username) {
  return `/@${encodeURIComponent(username)}`;
}

export function shopUrl(username, origin = window.location.origin) {
  return `${origin}${shopPath(username)}`;
}

// What people see and type: no scheme, and no "www." (the bare domain redirects to it).
export function shopLinkLabel(username, host = window.location.host) {
  return `${host.replace(/^www\./, "")}/@${username}`;
}

export function shopShareUrl(username, origin = window.location.origin) {
  return `${origin}/s/shops/${encodeURIComponent(username)}`;
}

export function lineShareShopHref(t, { username, displayName }, origin) {
  const text = t("shop.share.lineMessage", { name: displayName || username, url: shopShareUrl(username, origin) });
  return `https://line.me/R/share?text=${encodeURIComponent(text)}`;
}
