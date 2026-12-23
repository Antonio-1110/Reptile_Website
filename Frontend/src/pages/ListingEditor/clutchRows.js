// Mirrors the server (post/clutch.py): one animal is a normal listing, not a clutch.
export const CLUTCH_MIN_ANIMALS = 2;

let nextKey = 0;
// A blank clutch row for the editor; `key` only keeps React's list stable while rows are added and removed.
export function newClutchRow(fields = {}) {
  nextKey += 1;
  return { key: `row-${nextKey}`, id: null, label: "", sex: "unsexed", genetics: "", price: "", status: "available", ...fields };
}
