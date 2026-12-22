import FilterSection from "./FilterSection";
import OptionCount from "./OptionCount";
import { emptyOptionClass } from "./optionCountClass";
import "./MultiSelectFilter.css";

export default function MultiSelectFilter({ title, options, selectedValues, onChange, counts = null }) {
  const toggleOption = (value) => {
    const nextValues = selectedValues.includes(value)
      ? selectedValues.filter((selectedValue) => selectedValue !== value)
      : [...selectedValues, value];

    onChange(nextValues);
  };

  return (
    <FilterSection title={title}>
      <div className="multi-select-options">
        {options.map((option) => (
          <button
            type="button"
            key={option.value}
            className={`filter-option${selectedValues.includes(option.value) ? " selected" : ""}${emptyOptionClass(counts?.[option.value], selectedValues.includes(option.value))}`}
            onClick={() => toggleOption(option.value)}
            aria-pressed={selectedValues.includes(option.value)}
          >
            {option.label}
            <OptionCount count={counts ? counts[option.value] || 0 : null} />
          </button>
        ))}
      </div>
    </FilterSection>
  );
}
