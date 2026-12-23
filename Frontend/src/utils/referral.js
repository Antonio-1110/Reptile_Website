// An invite link (/signin?mode=register&ref=<code>) may be opened, browsed away from and come back to
// before signing up, so the code is kept for the browser session.
const KEY = "reptilian-referral";

export function rememberReferralCode(search = window.location.search) {
  const code = new URLSearchParams(search).get("ref");
  if (code && /^[a-z0-9]{4,12}$/i.test(code)) {
    try {
      sessionStorage.setItem(KEY, code.toLowerCase());
    } catch {
      // Storage can be unavailable (private mode); the code then only works on this page.
    }
  }
  return code || "";
}

export function readReferralCode() {
  const fromUrl = new URLSearchParams(window.location.search).get("ref");
  if (fromUrl) return fromUrl.toLowerCase();
  try {
    return sessionStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}
