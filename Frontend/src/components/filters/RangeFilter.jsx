import { useTranslation } from "react-i18next";
import FilterSection from "./FilterSection";
import "./RangeFilter.css";

export default function RangeFilter({
  title,
  min,
  max,
  rangeMin,
  rangeMax,
  step = 1,
  onMinChange,
  onMaxChange,
  allowDecimal = false,
  formatWithCommas = false,
}) {
  const { t } = useTranslation();
  // Each box has a visible Min / Max label; the full name ("Minimum age (years)") is for screen readers.
  const label = t(title);
  const valuePattern = allowDecimal ? /^\d*(\.\d?)?$/ : /^\d*$/;
  const handleInputChange = (value, onChange) => {
    const unformattedValue = value.replace(/,/g, "");
    if (valuePattern.test(unformattedValue)) onChange(unformattedValue);
  };
  const displayValue = (value) => (
    formatWithCommas && value !== "" ? Number(value).toLocaleString("en-US") : value
  );
  const handleKeyDown = (event) => {
    if (["e", "E", "+", "-"].includes(event.key)) event.preventDefault();
  };
  const clampValue = (value, onChange) => {
    if (value === "") return;

    const numericValue = Number(value.replace(/,/g, ""));
    const clampedValue = Math.min(rangeMax, Math.max(rangeMin, numericValue));
    onChange(clampedValue);
  };

  return (
    <FilterSection title={title}>
      <div className="range-filter">
        <div className="range-filter-inputs">
          <label className="range-filter-field">
            <span className="range-filter-label" aria-hidden="true">{t("compactFilters.min")}</span>
            <input
              type="text"
              inputMode={allowDecimal ? "decimal" : "numeric"}
              min={rangeMin}
              max={rangeMax}
              step={step}
              value={displayValue(min)}
              placeholder={t("compactFilters.any")}
              aria-label={t("filters.rangeMin", { label })}
              onChange={(event) => handleInputChange(event.target.value, onMinChange)}
              onKeyDown={handleKeyDown}
              onBlur={(event) => clampValue(event.target.value, onMinChange)}
            />
          </label>
          <label className="range-filter-field">
            <span className="range-filter-label" aria-hidden="true">{t("compactFilters.max")}</span>
            <input
              type="text"
              inputMode={allowDecimal ? "decimal" : "numeric"}
              min={rangeMin}
              max={rangeMax}
              step={step}
              value={displayValue(max)}
              placeholder={t("compactFilters.any")}
              aria-label={t("filters.rangeMax", { label })}
              onChange={(event) => handleInputChange(event.target.value, onMaxChange)}
              onKeyDown={handleKeyDown}
              onBlur={(event) => clampValue(event.target.value, onMaxChange)}
            />
          </label>
        </div>
      </div>
    </FilterSection>
  );
}