// The site's own drawings: flat reptiles seen from above, coloured only through the tone they sit in
// (tones.css), so they follow every look. Decorative: whatever they illustrate is always named in text.
import { speciesKind, speciesTone } from './speciesArt';

const INK = 'var(--tone-ink)';
const MID = 'var(--tone-mid)';
const LIGHT = 'var(--tone-light)';

export function Snake() {
  const body = 'M22 101 C36 109 50 100 62 98 L86 98 C109 98 109 70 86 70 L36 70 C13 70 13 42 36 42 L72 42';
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 92 C10 96 15 99 24 102" stroke={INK} strokeWidth="5" />
      <path d="M12 97 C16 99 20 101 26 102" stroke={INK} strokeWidth="10" />
      <path d={body} stroke={INK} strokeWidth="17" />
      <path d={body} stroke={MID} strokeWidth="11" strokeDasharray="7 13" strokeLinecap="butt" />
      <path d={body} stroke={LIGHT} strokeWidth="3.5" strokeDasharray="3 17" strokeDashoffset="-2" strokeLinecap="butt" />
      <path d="M103 42 h7 m0 0 l5 -4 m-5 4 l5 4" stroke="var(--tone-accent)" strokeWidth="2" />
      <path d="M70 33 C82 29 104 32 104 42 C104 52 82 55 70 51 Z" fill={INK} />
      <circle cx="91" cy="37.5" r="2.4" fill={LIGHT} />
      <circle cx="91" cy="46.5" r="2.4" fill={LIGHT} />
    </g>
  );
}

function Toes({ x, y, angle }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`} fill={INK}>
      {[-52, -26, 0, 26, 52].map((turn) => <ellipse key={turn} cx="0" cy="-6" rx="2" ry="5" transform={`rotate(${turn})`} />)}
    </g>
  );
}

export function Gecko() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g fill="none" stroke={INK} strokeWidth="6.5">
        <path d="M52 46 L34 42 L27 30" />
        <path d="M68 46 L86 42 L93 30" />
        <path d="M52 73 L34 78 L28 91" />
        <path d="M68 73 L86 78 L92 91" />
      </g>
      <Toes x="27" y="30" angle={-20} />
      <Toes x="93" y="30" angle={20} />
      <Toes x="28" y="91" angle={200} />
      <Toes x="92" y="91" angle={160} />
      <path d="M54 72 C54 90 72 92 70 104 C69 112 58 115 50 111 C60 110 63 105 61 100 C57 93 48 88 51 72 Z" fill={INK} stroke={INK} strokeWidth="3" />
      <path d="M60 34 C73 38 74 54 72 64 C70 77 65 82 60 82 C55 82 50 77 48 64 C46 54 47 38 60 34 Z" fill={INK} />
      <path d="M60 5 C70 6 76 16 74 25 C72 34 65 38 60 38 C55 38 48 34 46 25 C44 16 50 6 60 5 Z" fill={INK} />
      <g fill={MID}>
        <ellipse cx="60" cy="48" rx="6" ry="3.4" />
        <ellipse cx="60" cy="59" rx="7" ry="3.6" />
        <ellipse cx="60" cy="70" rx="5" ry="3" />
        <circle cx="56" cy="29" r="1.8" />
        <circle cx="64" cy="29" r="1.8" />
        <circle cx="68" cy="99" r="2.4" />
        <circle cx="61" cy="88" r="2.4" />
      </g>
      <circle cx="50.5" cy="19" r="3.6" fill={LIGHT} />
      <circle cx="69.5" cy="19" r="3.6" fill={LIGHT} />
      <path d="M50.5 17 v4 M69.5 17 v4" stroke={INK} strokeWidth="1.6" />
    </g>
  );
}

export function Lizard() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g fill="none" stroke={INK} strokeWidth="7">
        <path d="M50 46 L32 50 L22 40" />
        <path d="M70 46 L88 50 L98 40" />
        <path d="M51 72 L33 74 L25 87" />
        <path d="M69 72 L87 74 L95 87" />
      </g>
      <path d="M53 74 C55 92 66 98 82 114 C74 98 70 90 68 74 Z" fill={INK} stroke={INK} strokeWidth="3" />
      {/* The fringe of spines along each side. */}
      <path d="M46 36 l-7 3 l6 4 l-7 4 l7 3 l-6 5 l8 2 l-5 6 l8 1 M74 36 l7 3 l-6 4 l7 4 l-7 3 l6 5 l-8 2 l5 6 l-8 1" fill={MID} stroke={MID} strokeWidth="2.5" />
      <path d="M60 32 C76 34 78 50 75 62 C73 75 67 81 60 81 C53 81 47 75 45 62 C42 50 44 34 60 32 Z" fill={INK} />
      <path d="M60 4 C66 4 70 12 75 19 C81 28 73 37 60 37 C47 37 39 28 45 19 C50 12 54 4 60 4 Z" fill={INK} />
      <path d="M43 25 l-7 -2 l4 7 l-6 2 l9 4 M77 25 l7 -2 l-4 7 l6 2 l-9 4" fill={MID} stroke={MID} strokeWidth="2" />
      <g fill="none" stroke={MID} strokeWidth="3.4">
        <path d="M52 44 l8 4 l8 -4 M51 54 l9 4 l9 -4 M52 64 l8 4 l8 -4" />
        <path d="M62 88 l5 -1 M68 97 l5 -2" />
      </g>
      <circle cx="52" cy="20" r="2.8" fill={LIGHT} />
      <circle cx="68" cy="20" r="2.8" fill={LIGHT} />
    </g>
  );
}

export function Turtle() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <g fill={INK}>
        <path d="M60 4 C70 4 73 13 71 21 L68 32 H52 L49 21 C47 13 50 4 60 4 Z" />
        <ellipse cx="25" cy="40" rx="9" ry="15" transform="rotate(-48 25 40)" />
        <ellipse cx="95" cy="40" rx="9" ry="15" transform="rotate(48 95 40)" />
        <ellipse cx="29" cy="94" rx="8" ry="13" transform="rotate(42 29 94)" />
        <ellipse cx="91" cy="94" rx="8" ry="13" transform="rotate(-42 91 94)" />
        <path d="M56 104 L60 117 L64 104 Z" />
      </g>
      <ellipse cx="60" cy="67" rx="38" ry="42" fill={INK} />
      <ellipse cx="60" cy="67" rx="32" ry="36" fill={MID} />
      <g fill="none" stroke={INK} strokeWidth="3.2">
        <path d="M60 41 L73 49 V63 L60 71 L47 63 V49 Z" fill={LIGHT} />
        <path d="M47 77 L60 71 L73 77 V91 L60 98 L47 91 Z" fill={LIGHT} />
        <path d="M60 41 V31 M73 49 L83 42 M47 49 L37 42 M73 63 L92 68 M47 63 L28 68 M73 77 L73 63 M47 77 L47 63 M73 91 L82 95 M47 91 L38 95" />
      </g>
      <circle cx="54.5" cy="13" r="2.3" fill={LIGHT} />
      <circle cx="65.5" cy="13" r="2.3" fill={LIGHT} />
    </g>
  );
}

export function Chameleon() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 98 C34 92 74 100 116 92" fill="none" stroke={MID} strokeWidth="7" />
      <path d="M30 66 C12 68 8 90 24 91 C36 91 36 76 26 77 C21 78 21 84 25 84" fill="none" stroke={INK} strokeWidth="7" />
      <g fill="none" stroke={INK} strokeWidth="7">
        <path d="M44 72 L38 84 L44 95" />
        <path d="M70 72 L78 83 L72 95" />
      </g>
      <path d="M24 68 C28 40 58 30 76 40 L84 24 C100 26 108 40 111 51 C112 58 100 62 88 61 C82 76 40 84 24 68 Z" fill={INK} />
      <path d="M40 50 C38 58 40 66 43 71 M53 43 C50 54 52 66 56 74 M67 42 C64 52 66 62 71 70" fill="none" stroke={MID} strokeWidth="4.5" />
      <circle cx="93" cy="44" r="7.5" fill={MID} />
      <circle cx="95" cy="43.5" r="3" fill={LIGHT} />
    </g>
  );
}

export function Egg({ x = 60, y = 60, scale = 1, turn = 0, cracked = false }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${scale})`} strokeLinecap="round" strokeLinejoin="round">
      <ellipse rx="19" ry="26" fill={LIGHT} stroke={INK} strokeWidth="3" />
      <path d="M-11 -9 C-9 -16 -5 -19 -2 -20" fill="none" stroke={MID} strokeWidth="3" />
      {cracked && <path d="M-17 2 L-9 -4 L-4 4 L3 -5 L9 3 L17 -3" fill="none" stroke={INK} strokeWidth="2.6" />}
    </g>
  );
}

const DRAWINGS = { snake: Snake, gecko: Gecko, lizard: Lizard, turtle: Turtle, chameleon: Chameleon };

// One reptile, no background: for headings, empty states and scenes.
export default function ReptileArt({ kind = 'gecko', className = '' }) {
  const Drawing = DRAWINGS[kind] ?? Gecko;
  return (
    <svg viewBox="0 0 120 120" className={`reptile-art ${className}`.trim()} aria-hidden="true" focusable="false">
      <Drawing />
    </svg>
  );
}

// The tile that stands in for a photo: the kind of animal, in the species' own colour.
// `name` is the species name as the API gives it.
export function SpeciesTile({ name, tone, className = '' }) {
  return (
    <span className={`species-tile ${className}`.trim()} data-tone={tone ?? speciesTone(name)} aria-hidden="true">
      <ReptileArt kind={speciesKind(name)} />
    </span>
  );
}
