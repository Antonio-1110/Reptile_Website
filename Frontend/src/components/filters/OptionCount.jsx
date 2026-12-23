import "./OptionCount.css";

// How many listings an option would show (from the marketplace's facet counts). Nothing while the
// counts are loading or unknown, so a stale number never flashes.
export default function OptionCount({ count }) {
  if (count == null) return null;
  // Hidden from screen readers so the button keeps its plain name ("Male", not "Male22").
  return <span className="option-count" aria-hidden="true">{count}</span>;
}
