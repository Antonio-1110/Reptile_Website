import { getSpeciesLabel, matchSpecies } from "../../constants/species";

// What the quick listing flow remembers between listings on this device, so a seller listing a
// clutch fills in only species, sex and price after the first one.
const DEFAULTS_KEY = "quickListingDefaults";

export function loadQuickDefaults() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEFAULTS_KEY) || "{}");
    return {
      location: typeof saved.location === "string" ? saved.location : "",
      shippingMethods: Array.isArray(saved.shippingMethods) ? saved.shippingMethods : ["localPickup"],
    };
  } catch {
    return { location: "", shippingMethods: ["localPickup"] };
  }
}

export function saveQuickDefaults({ location, shippingMethods }) {
  try {
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify({ location, shippingMethods }));
  } catch {
    // Storage unavailable: the next listing just starts blank.
  }
}

// A title from what the seller already picked, e.g. "Ball Pythons · Pastel · Female". They can edit it.
export function buildQuickTitle(t, { speciesName, sex, genetics }) {
  const parts = [speciesName && getSpeciesLabel(t, speciesName)];
  if (genetics?.trim()) parts.push(genetics.trim());
  if (sex && sex !== "unsexed") parts.push(t(`createListing.sex.${sex}`));
  return parts.filter(Boolean).join(" · ").slice(0, 200);
}

// The species list entry the typed text names (its label in either language, stored name or alias).
export function resolveSpecies(t, speciesList, typed) {
  return matchSpecies(t, speciesList || [], typed).exact;
}

// The listing editor's form shape (what createListing expects) from the quick form.
export function toListingForm(t, quick, speciesList) {
  const species = resolveSpecies(t, speciesList, quick.species);
  const speciesName = species ? species.name : quick.species.trim();
  return {
    title: quick.title.trim() || buildQuickTitle(t, { speciesName, sex: quick.sex, genetics: quick.genetics }),
    description: quick.notes.trim(),
    price: quick.price,
    category: "live_animal",
    species: speciesName,
    speciesId: species ? species.id : null,
    sex: quick.sex,
    genetics: quick.genetics,
    lifeStage: quick.lifeStage,
    ageYears: "",
    weight: "",
    size: "",
    diets: [],
    location: quick.location,
    shippingMethods: quick.shippingMethods,
  };
}
