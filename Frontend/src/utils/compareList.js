// The animals a buyer picked to compare side by side (/compare). Kept in this browser only, like
// recently viewed listings: nothing about it reaches the server. Live animals only, since what's worth
// comparing (morph, sex, size, age, diet) is theirs.
const KEY = "reptilian-compare";
export const COMPARE_LIMIT = 4;
const listeners = new Set();

export function readCompareList() {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(ids) ? ids.filter((id) => Number.isInteger(id) && id > 0).slice(0, COMPARE_LIMIT) : [];
  } catch {
    return [];
  }
}

function write(ids) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    // Full or unavailable storage: the list just isn't kept.
  }
  listeners.forEach((listener) => listener(ids));
}

// Adds or removes a listing. Returns false (and changes nothing) when the list is already full.
export function toggleCompare(id) {
  const ids = readCompareList();
  if (ids.includes(id)) {
    write(ids.filter((item) => item !== id));
    return true;
  }
  if (ids.length >= COMPARE_LIMIT) return false;
  write([...ids, id]);
  return true;
}

export function removeFromCompare(id) {
  write(readCompareList().filter((item) => item !== id));
}

export function clearCompare() {
  write([]);
}

// Calls `listener(ids)` whenever the list changes on this page; returns the unsubscribe function.
export function subscribeCompare(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
