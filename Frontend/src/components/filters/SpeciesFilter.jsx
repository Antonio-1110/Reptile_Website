import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import FilterSection from "./FilterSection";
import { emptyOptionClass } from "./optionCountClass";
import "./OptionCount.css";
import { getSpecies } from "../../api/listingsApi";
import { getSpeciesLabel } from "../../constants/species";
import { speciesOptions } from "./speciesOptions";
import "./MultiSelectFilter.css";
import "./SpeciesFilter.css";

// Pick one or more species (values are catalog names, as the API's species_name filter takes them).
// `counts` ({ name: n }, from the facet counts) replaces each species' overall count when known.
export default function SpeciesFilter({ selectedValues, onChange, counts = null }) {
  const { t } = useTranslation();
  const [speciesList, setSpeciesList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const inputId = useId();

  useEffect(() => {
    let cancelled = false;
    getSpecies()
      .then((list) => { if (!cancelled) setSpeciesList(list); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  const toggle = (name) => onChange(selectedValues.includes(name)
    ? selectedValues.filter((value) => value !== name)
    : [...selectedValues, name]);

  // With facet counts, species are ranked (and counted) by what the current search would show.
  const ranked = speciesList && counts ? speciesList.map((species) => ({ ...species, listing_count: counts[species.name] || 0 })) : speciesList;
  const options = ranked ? speciesOptions(t, ranked, query, selectedValues, showAll) : [];
  const hiddenCount = speciesList && !query && !showAll ? speciesList.length - options.length : 0;

  return (
    <FilterSection title="speciesFilter.title">
      <label htmlFor={inputId} className="species-filter-label">{t("speciesFilter.find")}</label>
      <input
        id={inputId}
        type="search"
        className="species-filter-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("speciesFilter.placeholder")}
        autoComplete="off"
      />
      {failed && <p className="species-filter-note" role="alert">{t("speciesFilter.loadError")}</p>}
      {!speciesList && !failed && <p className="species-filter-note">{t("speciesFilter.loading")}</p>}
      <div className="multi-select-options">
        {options.map((species) => {
          const selected = selectedValues.includes(species.name);
          const count = species.listing_count || 0;
          return (
            <button
              type="button"
              key={species.id}
              className={`filter-option${selected ? " selected" : ""}${counts ? emptyOptionClass(count, selected) : ""}`}
              aria-pressed={selected}
              onClick={() => toggle(species.name)}
            >
              {t("speciesFilter.option", { name: getSpeciesLabel(t, species.name), count })}
            </button>
          );
        })}
      </div>
      {speciesList && query && options.length === 0 && <p className="species-filter-note">{t("speciesFilter.noMatch")}</p>}
      {(hiddenCount > 0 || (showAll && !query)) && (
        <button type="button" className="species-filter-more" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>
          {showAll ? t("speciesFilter.showFewer") : t("speciesFilter.showAll", { count: speciesList.length })}
        </button>
      )}
    </FilterSection>
  );
}
