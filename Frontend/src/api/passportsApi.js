import { authFetch, isLoggedIn } from "./authApi";
import { API_URL, apiFetch, requestFailedMessage } from "./http";

// Animal passports (/api/v1/passports/): one page per animal with its parents, hatch date and log,
// reached by a QR code, which passes to the buyer after a sale. Responses keep the API's snake_case
// field names; the pages read them as they are.

async function publicGet(path) {
  const response = await apiFetch(`${API_URL}${path}`, { method: "GET" });
  if (!response.ok) {
    const error = new Error(requestFailedMessage(response.status));
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// Signed in, the keeper also sees private passports and their own controls; a dead token falls back
// to the public view.
async function readWithViewer(path) {
  if (!isLoggedIn()) return publicGet(path);
  try {
    return await authFetch(path, { method: "GET" });
  } catch (error) {
    if (error.status === 401) return publicGet(path);
    throw error;
  }
}

// The public address printed in the QR code.
export function passportUrl(code) {
  return `${window.location.origin}/passports/${code}`;
}

export function claimUrl(token) {
  return `${window.location.origin}/passports/claim/${token}`;
}

export function getMyPassports() {
  return authFetch("/passports/", { method: "GET" });
}

export function getPassport(code) {
  return readWithViewer(`/passports/${encodeURIComponent(code.toUpperCase())}/`);
}

// Blank text fields go as "", blank choices as null, so clearing a field in the form clears it.
export function passportPayload(values) {
  const nullable = (value) => (value === "" || value === undefined ? null : value);
  return {
    name: values.name.trim(),
    species: nullable(values.species),
    sex: values.sex,
    genetics: values.genetics.trim(),
    hatch_date: nullable(values.hatchDate),
    sire: nullable(values.sire),
    dam: nullable(values.dam),
    sire_note: values.sireNote.trim(),
    dam_note: values.damNote.trim(),
    origin_note: values.originNote.trim(),
    care_notes: values.careNotes.trim(),
    listing: nullable(values.listing),
    clutch_animal: values.listing ? nullable(values.clutchAnimal) : null,
    is_public: values.isPublic,
    i_bred_this: values.iBredThis,
  };
}

export function createPassport(values) {
  return authFetch("/passports/", { method: "POST", body: JSON.stringify(passportPayload(values)) });
}

export function updatePassport(code, values) {
  return authFetch(`/passports/${code}/`, { method: "PATCH", body: JSON.stringify(passportPayload(values)) });
}

export function deletePassport(code) {
  return authFetch(`/passports/${code}/`, { method: "DELETE" });
}

export function createClutch(fields) {
  return authFetch("/passports/clutch/", { method: "POST", body: JSON.stringify(fields) });
}

export function addEntry(code, entry) {
  return authFetch(`/passports/${code}/entries/`, { method: "POST", body: JSON.stringify(entry) });
}

export function deleteEntry(code, entryId) {
  return authFetch(`/passports/${code}/entries/${entryId}/`, { method: "DELETE" });
}

// One entry (a feeding day, a shed) on many animals at once.
export function logForMany(codes, entry) {
  return authFetch("/passports/log/", { method: "POST", body: JSON.stringify({ ...entry, codes }) });
}

export function startTransfer(code) {
  return authFetch(`/passports/${code}/transfer/`, { method: "POST" });
}

export function cancelTransfer(code) {
  return authFetch(`/passports/${code}/transfer/`, { method: "DELETE" });
}

export function previewClaim(token) {
  return authFetch(`/passports/claim/?token=${encodeURIComponent(token)}`, { method: "GET" });
}

export function claimPassport(token) {
  return authFetch("/passports/claim/", { method: "POST", body: JSON.stringify({ token }) });
}

// "Today" as the API expects dates (YYYY-MM-DD), in the keeper's own time zone.
export function todayIso(now = new Date()) {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

// Whole days since a YYYY-MM-DD date, for "fed 5 days ago"; null without a date.
export function daysSince(isoDate, now = new Date()) {
  if (!isoDate) return null;
  const [year, month, day] = isoDate.split("-").map(Number);
  const then = new Date(year, month - 1, day);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today - then) / 86400000));
}

// Age from the hatch date, in whole months (under two years) or years.
export function ageParts(isoDate, now = new Date()) {
  if (!isoDate) return null;
  const [year, month, day] = isoDate.split("-").map(Number);
  let months = (now.getFullYear() - year) * 12 + (now.getMonth() + 1 - month);
  if (now.getDate() < day) months -= 1;
  months = Math.max(0, months);
  return months < 24 ? { unit: "months", count: months } : { unit: "years", count: Math.floor(months / 12) };
}
