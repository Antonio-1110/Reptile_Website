// LINE Login (OpenID Connect): the browser goes to LINE's authorize page and comes back to
// /auth/line/callback with a one-time code, which the backend swaps for the person's LINE identity
// (authentication/line.py). `state` stops another site from sending someone here with its own code;
// `nonce` ties the ID token LINE issues to this sign-in attempt. Both are kept in sessionStorage, which
// survives the round trip to LINE in the same tab.

export const LINE_CHANNEL_ID = import.meta.env.VITE_LINE_CHANNEL_ID;
const AUTHORIZE_URL = "https://access.line.me/oauth2/v2.1/authorize";
const STORAGE_KEY = "lineLogin";

export const lineLoginEnabled = () => Boolean(LINE_CHANNEL_ID);

export const lineRedirectUri = () => `${window.location.origin}/auth/line/callback`;

function randomToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The authorize URL for a new attempt, remembering where to go afterwards. `link` means a signed-in
// member is adding LINE to their account rather than signing in.
export function buildLineLoginUrl({ next = "/", link = false, language = "en" } = {}) {
  const state = randomToken();
  const nonce = randomToken();
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ state, nonce, next, link }));
  } catch {
    // Without storage the callback can't check the state, and will refuse the sign-in.
  }
  const params = new URLSearchParams({
    response_type: "code",
    client_id: LINE_CHANNEL_ID || "",
    redirect_uri: lineRedirectUri(),
    state,
    nonce,
    scope: "profile openid email",
    // Lets people already signed in to LINE on this device skip typing their password.
    bot_prompt: "normal",
    ui_locales: language.startsWith("zh") ? "zh-TW" : "en",
  });
  return `${AUTHORIZE_URL}?${params}`;
}

// Reads the callback URL against the attempt this tab started. Returns {code, nonce, next, link} or
// {error} ("denied" if the person cancelled at LINE, "invalid" for anything that doesn't check out).
export function readLineCallback(search) {
  const params = new URLSearchParams(search);
  let saved = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  const next = saved?.next || "/";
  if (params.get("error")) return { error: "denied", next, link: Boolean(saved?.link) };
  const code = params.get("code");
  if (!saved || !code || params.get("state") !== saved.state) return { error: "invalid", next: "/", link: false };
  return { code, nonce: saved.nonce, next, link: Boolean(saved.link) };
}
