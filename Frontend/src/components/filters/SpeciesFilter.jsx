import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import FilterSection from "./FilterSection";
import { emptyOptionClass } from "./optionCountClass";
import "./OptionCount.css";
import { getSpecies } from "../../api/listingsApi";
import { getSpeciesLabel } from "../../constants/species";
import { speciesOptions } from "./speciesOptions";
import "./SpeciesFilter.css";

// Pick one or more species (values are catalog names, as the API's species_name filter takes them).
// A search box holds the chosen species as removable tags; typing (or just focusing it) suggests
// species below it, so the sidebar doesn't carry a column of every species.
// `counts` ({ name: n }, from the facet counts) replaces each species' overall count when known.
export default function SpeciesFilter({ selectedValues, onChange, counts = null }) {
  const { t } = useTranslation();
  const [speciesList, setSpeciesList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  // The suggestion the arrow keys have highlighted (-1: none); focus stays in the input throughout.
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);
  const inputId = useId();
  const listId = useId();

  useEffect(() => {
    let cancelled = false;
    getSpecies()
      .then((list) => { if (!cancelled) setSpeciesList(list); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  // With facet counts, species are ranked (and counted) by what the current search would show.
  const ranked = speciesList && counts ? speciesList.map((species) => ({ ...species, listing_count: counts[species.name] || 0 })) : speciesList;
  const options = ranked ? speciesOptions(t, ranked, query, selectedValues) : [];
  const menuVisible = menuOpen && Boolean(speciesList);
  const activeId = menuVisible && active >= 0 && active < options.length ? `${listId}-${active}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  const add = (name) => {
    onChange([...selectedValues, name]);
    setQuery("");
    setActive(-1);
  };
  const remove = (name) => {
    onChange(selectedValues.filter((value) => value !== name));
    inputRef.current?.focus();
  };

  const handleKeyDown = (event) => {
    const count = options.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!count) return;
      event.preventDefault(); // keep the caret where it is
      const step = event.key === "ArrowDown" ? 1 : -1;
      setMenuOpen(true);
      // Wraps around at either end; the first press starts from the top (Down) or bottom (Up).
      setActive((current) => (!menuVisible || current < 0 ? (step > 0 ? 0 : count - 1) : (current + step + count) % count));
    } else if (event.key === "Enter") {
      // Enter picks the highlighted species, or the only/best match for what was typed.
      const pick = activeId ? options[active] : (query.trim() && options[0]);
      event.preventDefault();
      if (pick) add(pick.name);
    } else if (event.key === "Escape" && menuVisible) {
      event.preventDefault();
      setMenuOpen(false);
      setActive(-1);
    } else if (event.key === "Backspace" && !query && selectedValues.length) {
      onChange(selectedValues.slice(0, -1));
    }
  };

  return (
    <FilterSection title="speciesFilter.title">
      <div className="species-filter">
        <label htmlFor={inputId} className="species-filter-label">{t("speciesFilter.find")}</label>
        {/* Clicking the box's empty space puts the caret in the input, as in any tag field. */}
        <div className="species-filter-box" onClick={() => inputRef.current?.focus()}>
          {selectedValues.map((name) => (
            <span key={name} className="species-filter-tag">
              {getSpeciesLabel(t, name)}
              <button
                type="button"
                className="species-filter-tag-remove"
                aria-label={t("speciesFilter.remove", { name: getSpeciesLabel(t, name) })}
                onClick={(event) => { event.stopPropagation(); remove(name); }}
              >
                ×
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            className="species-filter-input"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setMenuOpen(true); setActive(-1); }}
            onFocus={() => setMenuOpen(true)}
            onBlur={() => { setMenuOpen(false); setActive(-1); }}
            onKeyDown={handleKeyDown}
            placeholder={selectedValues.length ? t("speciesFilter.addAnother") : t("speciesFilter.placeholder")}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={menuVisible}
            aria-controls={listId}
            aria-activedescendant={activeId}
          />
        </div>
        {failed && <p className="species-filter-note" role="alert">{t("speciesFilter.loadError")}</p>}
        {!speciesList && !failed && <p className="species-filter-note">{t("speciesFilter.loading")}</p>}
        {menuVisible && options.length > 0 && (
          // In the page flow rather than floating: the sidebar scrolls on its own, which would clip a popup.
          // preventDefault keeps focus in the input, so picking a species doesn't close the list first.
          <ul id={listId} role="listbox" aria-label={t("speciesFilter.suggestions")} className="species-filter-menu" onMouseDown={(event) => event.preventDefault()}>
            {options.map((species, index) => {
              const count = species.listing_count || 0;
              return (
                <li
                  key={species.id}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={`species-filter-option${index === active ? " is-active" : ""}${counts ? emptyOptionClass(count, false) : ""}`}
                  onClick={() => add(species.name)}
                >
                  {t("speciesFilter.option", { name: getSpeciesLabel(t, species.name), count })}
                </li>
              );
            })}
          </ul>
        )}
        {menuVisible && query && options.length === 0 && <p className="species-filter-note">{t("speciesFilter.noMatch")}</p>}
      </div>
    </FilterSection>
  );
}
