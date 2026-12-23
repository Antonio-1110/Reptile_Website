import { authFetch } from "./authApi";

// The staff page's calls (backend staff/). After the authenticator code is confirmed the server hands
// back a signed staff session, kept for this tab only (sessionStorage) and sent with every staff call,
// so a stolen password or a stolen sign-in token alone can't reach the staff API.
const SESSION_KEY = "staffSession";

export function getStaffSession() {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function clearStaffSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing stored.
  }
}

function storeStaffSession(token) {
  try {
    sessionStorage.setItem(SESSION_KEY, token);
  } catch {
    // Storage unavailable: the code has to be entered again on the next page load.
  }
}

// Fired when the server refuses the staff session (expired), so the page asks for a code again.
export const STAFF_SESSION_EXPIRED = "reptilian:staff-session-expired";

async function staffFetch(path, options = {}) {
  const session = getStaffSession();
  try {
    return await authFetch(`/staff${path}`, {
      ...options,
      headers: { ...(session ? { "X-Staff-Session": session } : {}), ...options.headers },
    });
  } catch (error) {
    if (error.status === 403 && session) {
      clearStaffSession();
      window.dispatchEvent(new Event(STAFF_SESSION_EXPIRED));
    }
    throw error;
  }
}

const post = (path, body = {}) => staffFetch(path, { method: "POST", body: JSON.stringify(body) });
const put = (path, body) => staffFetch(path, { method: "PUT", body: JSON.stringify(body) });
const get = (path, params) => {
  const query = params ? new URLSearchParams(Object.entries(params).filter(([, value]) => value !== "" && value != null)).toString() : "";
  return staffFetch(query ? `${path}?${query}` : path, { method: "GET" });
};

export const getTwoFactorStatus = () => get("/2fa/");
export const startTwoFactorSetup = () => post("/2fa/setup/");
export async function verifyTwoFactor(code) {
  const { session } = await post("/2fa/verify/", { code: code.replace(/\s/g, "") });
  storeStaffSession(session);
}

export const getDashboard = () => get("/dashboard/");

export const getReports = () => get("/reports/");
export const moderateListing = (listing, decision, reason) => post(`/reports/listings/${listing.type}/${listing.id}/`, { decision, reason });
export const moderateWanted = (adId, decision, reason) => post(`/reports/wanted/${adId}/`, { decision, reason });
export const dismissAccountReports = (accountId, reason) => post(`/reports/accounts/${accountId}/dismiss/`, { reason });

export const searchListings = (params) => get("/listings/", params);
export const listingAction = (listing, action, reason = "") => post(`/listings/${listing.type}/${listing.id}/${action}/`, { reason });

export const searchAccounts = (params) => get("/accounts/", params);
export const getAccount = (id) => get(`/accounts/${id}/`);
export const accountAction = (id, action, body = {}) => post(`/accounts/${id}/${action}/`, body);

export const getSpeciesRequests = () => get("/species-requests/");
export const decideSpeciesRequest = (id, body) => post(`/species-requests/${id}/`, body);
export const getPermits = () => get("/permits/");
export const decidePermit = (id, body) => post(`/permits/${id}/`, body);

export const getApplications = () => get("/applications/");
export const decideApplication = (id, decision, reason = "") => post(`/applications/${id}/`, { decision, reason });

export const getMoney = () => get("/money/");
export const moneyAction = (item, action, reason = "") => post(`/money/${item.kind}/${item.id}/${action}/`, { reason });

export const getBanner = () => get("/banner/");
export const saveBanner = (banner) => put("/banner/", banner);

export const getSwitches = () => get("/switches/");
export const setSwitch = (name, enabled) => put("/switches/", { name, enabled });

export const getAuditLog = (params) => get("/audit/", params);

export const getShillFlags = () => get("/shill-flags/");
export const decideShillFlag = (id, decision, reason = "") => post(`/shill-flags/${id}/`, { decision, reason });
