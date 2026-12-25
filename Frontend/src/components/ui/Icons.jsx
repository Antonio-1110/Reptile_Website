// Drawn icons in the same line style as BookmarkIcon, used where text characters (▾ ⚑ ★ ♥) used to
// stand in: those change shape from font to font and never matched the drawn heart and bookmark.
// All take the text colour and are hidden from screen readers; the control around them names itself.
function Svg({ className, children, fill = 'none', strokeWidth = 2 }) {
  return (
    <svg
      className={`ui-icon ${className}`.trim()}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill={fill}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function ChevronIcon({ up = false, className = '' }) {
  return <Svg className={className}><path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} /></Svg>;
}

export function FlagIcon({ className = '' }) {
  return <Svg className={className}><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></Svg>;
}

export function HeartIcon({ className = '' }) {
  return (
    <Svg className={className} fill="currentColor" strokeWidth={1.5}>
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
    </Svg>
  );
}

const STAR = 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z';

export function StarIcon({ filled = true, className = '' }) {
  return <Svg className={className} fill={filled ? 'currentColor' : 'none'} strokeWidth={1.5}><path d={STAR} /></Svg>;
}

// A row of five stars for a whole-number rating.
export function StarRating({ rating, className = '' }) {
  return (
    <span className={`star-rating ${className}`.trim()} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} filled={n <= rating} />)}
    </span>
  );
}
