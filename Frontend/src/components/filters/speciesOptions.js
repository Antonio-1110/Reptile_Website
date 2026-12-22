import { getSpeciesLabel, normalizeSpeciesName } from "../../constants/species";

// Without a search, only the species with the most listings show (plus any already chosen).
const SHORT_LIST = 8;

// Every name a species answers to: its label in either language, catalog name and aliases (e.g. 豹紋守宮).
function matches(t, species, key) {
  return [getSpeciesLabel(t, species.name), species.name, ...(species.aliases || [])]
    .some((term) => normalizeSpeciesName(term).includes(key));
}

// The species, most listed first (then alphabetically in the UI language), that the filter offers.
export function speciesOptions(t, speciesList, query, selected, showAll) {
  const key = normalizeSpeciesName(query);
  const sorted = [...speciesList].sort((a, b) => (b.listing_count || 0) - (a.listing_count || 0)
    || getSpeciesLabel(t, a.name).localeCompare(getSpeciesLabel(t, b.name)));
  if (key) return sorted.filter((species) => matches(t, species, key));
  if (showAll) return sorted;
  const top = sorted.slice(0, SHORT_LIST);
  const chosenElsewhere = sorted.filter((species) => selected.includes(species.name) && !top.includes(species));
  return [...top, ...chosenElsewhere];
}
