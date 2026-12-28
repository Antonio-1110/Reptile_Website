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

export function HeartIcon({ filled = true, className = '' }) {
  return (
    <Svg className={className} fill={filled ? 'currentColor' : 'none'} strokeWidth={filled ? 1.5 : 2}>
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

export function MenuIcon({ className = '' }) {
  return <Svg className={className}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>;
}

export function CloseIcon({ className = '' }) {
  return <Svg className={className}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
}

// The equipment stand-in when a listing has no photo: a plain toolbox, drawn like the reptile art.
export function ToolboxIcon({ className = '' }) {
  return (
    <Svg className={className} strokeWidth={1.6}>
      <rect x="3" y="8" width="18" height="11" rx="2" />
      <path d="M9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18M10 13v2h4v-2" />
    </Svg>
  );
}

// Header and phone tab bar icons (components/layout).
export function BellIcon({ className = '' }) {
  return <Svg className={className} strokeWidth={1.8}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 21h4" /></Svg>;
}

export function HomeIcon({ className = '' }) {
  return <Svg className={className} strokeWidth={1.8}><path d="M4 11l8-7 8 7v9H4z" /><path d="M10 20v-6h4v6" /></Svg>;
}

export function MarketIcon({ className = '' }) {
  return <Svg className={className} strokeWidth={1.8}><path d="M4 9h16l-1 11H5z" /><path d="M8 9V7a4 4 0 0 1 8 0v2" /></Svg>;
}

export function PlusIcon({ className = '' }) {
  return <Svg className={className}><path d="M12 5v14M5 12h14" /></Svg>;
}

export function CompassIcon({ className = '' }) {
  return <Svg className={className} strokeWidth={1.8}><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></Svg>;
}

export function PersonIcon({ className = '' }) {
  return <Svg className={className} strokeWidth={1.8}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></Svg>;
}
