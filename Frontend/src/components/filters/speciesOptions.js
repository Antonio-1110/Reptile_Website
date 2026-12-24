import { getSpeciesLabel, normalizeSpeciesName } from "../../constants/species";

// Every name a species answers to: its label in either language, catalog name and aliases (e.g. 豹紋守宮).
function matches(t, species, key) {
  return [getSpeciesLabel(t, species.name), species.name, ...(species.aliases || [])]
    .some((term) => normalizeSpeciesName(term).includes(key));
}

// The species the search box suggests: most listed first (then alphabetically in the UI language),
// matching what's typed, leaving out the ones already chosen (they're tags in the box).
export function speciesOptions(t, speciesList, query, selected) {
  const key = normalizeSpeciesName(query);
  return [...speciesList]
    .filter((species) => !selected.includes(species.name) && (!key || matches(t, species, key)))
    .sort((a, b) => (b.listing_count || 0) - (a.listing_count || 0)
      || getSpeciesLabel(t, a.name).localeCompare(getSpeciesLabel(t, b.name)));
}
