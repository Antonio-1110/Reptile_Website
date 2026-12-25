import "./SpeciesPicker.css";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Egg, SpeciesTile } from "../../components/art/ReptileArt";
import { getSpeciesLabel } from "../../constants/species";

// A select whose options are drawings. Focus stays on the button and the arrow keys move a highlight
// (the ARIA "select-only combobox" pattern), so it works like the native one for keyboards and readers.
export default function SpeciesPicker({ species, value, onChange }) {
  const { t } = useTranslation();
  const id = useId();
  const rootRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = species.find((item) => String(item.id) === value);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);
  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    setActive(Math.max(0, species.indexOf(chosen)));
    setOpen(true);
  };
  const choose = (item) => {
    setOpen(false);
    if (String(item.id) !== value) onChange(String(item.id));
  };
  // Options wrap into columns on wide screens, so up and down move by a row.
  const columns = () => {
    const options = [...(listRef.current?.children ?? [])];
    return options.filter((option) => option.offsetTop === options[0].offsetTop).length || 1;
  };
  const handleKeyDown = (event) => {
    const openKeys = ["ArrowDown", "ArrowUp", "Enter", " "];
    if (!open) {
      if (openKeys.includes(event.key)) { event.preventDefault(); show(); }
      return;
    }
    const last = species.length - 1;
    const moves = {
      ArrowRight: () => active + 1,
      ArrowLeft: () => active - 1,
      ArrowDown: () => (active + columns() <= last ? active + columns() : last),
      ArrowUp: () => (active - columns() >= 0 ? active - columns() : 0),
      Home: () => 0,
      End: () => last,
    };
    if (moves[event.key]) {
      event.preventDefault();
      setActive(Math.min(last, Math.max(0, moves[event.key]())));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(species[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="species-picker" ref={rootRef}>
      <button
        type="button"
        role="combobox"
        className="species-picker-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={handleKeyDown}
      >
        {chosen ? <SpeciesTile name={chosen.name} /> : (
          <span className="species-tile" data-tone="amber" aria-hidden="true">
            <svg viewBox="0 0 120 120" className="reptile-art" focusable="false"><Egg scale={1.7} turn={8} cracked /></svg>
          </span>
        )}
        <span className="species-picker-words">
          <span id={`${id}-label`} className="species-picker-label">{t("pairing.species")}</span>
          <span id={`${id}-value`} className="species-picker-value">{chosen ? getSpeciesLabel(t, chosen.name) : t("pairing.chooseSpecies")}</span>
        </span>
        <span className="species-picker-arrow" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M6 9.5l6 6 6-6" /></svg>
        </span>
      </button>
      <ul id={`${id}-list`} ref={listRef} role="listbox" aria-label={t("pairing.species")} className="species-picker-list" hidden={!open}>
        {species.map((item, index) => (
          <li
            key={item.id}
            id={`${id}-${index}`}
            role="option"
            aria-selected={item === chosen}
            className={index === active ? "is-active" : undefined}
            onPointerMove={() => setActive(index)}
            onClick={() => choose(item)}
          >
            <SpeciesTile name={item.name} />
            <span>{getSpeciesLabel(t, item.name)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
