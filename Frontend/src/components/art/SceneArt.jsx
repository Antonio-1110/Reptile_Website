// The drawing at the side of a page's heading (PageHero), one per feature, made of the same reptiles.
import { Chameleon, Egg, Gecko, Lizard, Snake, Turtle } from './ReptileArt';

const INK = 'var(--tone-ink)';
const MID = 'var(--tone-mid)';
const LIGHT = 'var(--tone-light)';
const ACCENT = 'var(--tone-accent)';

const at = (x, y, scale = 1, turn = 0) => `translate(${x} ${y}) scale(${scale}) rotate(${turn} 60 60)`;
const Card = ({ x, y, width, height, turn = 0, fill = LIGHT, children }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn} ${width / 2} ${height / 2})`}>
    <rect width={width} height={height} rx="12" fill={fill} stroke={INK} strokeWidth="3" />
    {children}
  </g>
);
const Lines = ({ x, y, widths, gap = 11, color = MID }) => widths.map((width, index) => (
  <path key={index} d={`M${x} ${y + index * gap} h${width}`} stroke={color} strokeWidth="5" strokeLinecap="round" />
));

const SCENES = {
  // A clutch in the nest, the first one pipping.
  hatches: (
    <>
      <ellipse cx="180" cy="196" rx="150" ry="30" fill={MID} />
      <Egg x={92} y={160} scale={1.45} turn={-14} />
      <Egg x={268} y={162} scale={1.4} turn={16} />
      <Egg x={140} y={150} scale={1.6} turn={-4} />
      <g transform="translate(178 52)"><path d="M22 76 C14 48 40 44 38 22" fill="none" stroke={INK} strokeWidth="20" strokeLinecap="round" /><path d="M22 76 C14 48 40 44 38 22" fill="none" stroke={MID} strokeWidth="13" strokeDasharray="7 12" /><path d="M25 22 C22 4 32 -6 40 -6 C50 -5 54 6 51 22 C48 33 28 33 25 22 Z" fill={INK} /><circle cx="33" cy="8" r="3" fill={LIGHT} /><circle cx="46" cy="8" r="3" fill={LIGHT} /></g>
      <g transform="translate(204 152)"><path d="M-30 -10 L-20 -22 L-10 -10 L0 -24 L10 -10 L21 -21 L30 -9 C34 22 18 42 0 42 C-18 42 -34 22 -30 -10 Z" fill={LIGHT} stroke={INK} strokeWidth="4" strokeLinejoin="round" /></g>
      <path d="M42 200 q14 -16 28 0 M286 202 q14 -16 28 0 M108 208 q14 -14 28 0 M220 210 q14 -14 28 0" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  // A notice pinned to a board, under a magnifying glass.
  wanted: (
    <>
      <Card x={40} y={52} width={112} height={138} turn={-7} fill={MID}><Lines x={18} y={30} widths={[70, 52, 62]} color={LIGHT} /></Card>
      <Card x={112} y={28} width={136} height={168} turn={3}>
        <circle cx="68" cy="14" r="6" fill={ACCENT} />
        <Lines x={28} y={138} widths={[80, 54]} />
      </Card>
      <g transform={at(124, 44, 0.92, 4)}><Gecko /></g>
      <circle cx="254" cy="124" r="46" fill={LIGHT} fillOpacity="0.55" stroke={INK} strokeWidth="9" />
      <path d="M288 158 L322 194" stroke={INK} strokeWidth="15" strokeLinecap="round" />
      <path d="M226 112 C230 98 242 92 254 92" fill="none" stroke={LIGHT} strokeWidth="6" strokeLinecap="round" />
    </>
  ),
  // A house with someone already in.
  rehoming: (
    <>
      <ellipse cx="180" cy="202" rx="150" ry="16" fill={MID} />
      <path d="M78 104 L180 26 L282 104 V200 H78 Z" fill={LIGHT} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M62 114 L180 22 L298 114" fill="none" stroke={INK} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M236 40 h22 v36 l-22 -17 Z" fill={INK} />
      <g transform={at(119, 82, 1, 0)}><Turtle /></g>
      <path d="M180 78 C173 66 156 70 159 82 C161 90 172 95 180 101 C188 95 199 90 201 82 C204 70 187 66 180 78 Z" transform="translate(45 -8) scale(0.75)" fill={ACCENT} />
    </>
  ),
  // Cups on an expo table, under bunting.
  expos: (
    <>
      <path d="M20 30 C110 66 250 66 340 30" fill="none" stroke={INK} strokeWidth="3" />
      {[[48, 40, MID], [96, 51, ACCENT], [146, 57, INK], [196, 57, MID], [246, 51, ACCENT], [294, 40, INK]].map(([x, y, fill]) => <path key={x} d={`M${x - 14} ${y} h28 l-14 26 Z`} fill={fill} />)}
      <rect x="30" y="176" width="300" height="14" rx="7" fill={INK} />
      <path d="M44 190 h272 v30 H44 Z" fill={MID} />
      {[62, 146, 230].map((x) => <path key={x} d={`M${x} 104 h70 l-8 72 h-54 Z`} fill={LIGHT} stroke={INK} strokeWidth="4" strokeLinejoin="round" />)}
      {[62, 146, 230].map((x) => <rect key={x} x={x - 5} y="96" width="80" height="12" rx="6" fill={INK} />)}
      <g transform={at(70, 112, 0.45)}><Snake /></g>
      <g transform={at(154, 112, 0.46)}><Gecko /></g>
      <g transform={at(238, 112, 0.45)}><Lizard /></g>
    </>
  ),
  // A check-up.
  vets: (
    <>
      <circle cx="172" cy="116" r="88" fill={MID} />
      <g transform={at(94, 38, 1.32, -18)}><Gecko /></g>
      <path d="M20 176 h54 l12 -26 l18 50 l16 -38 l8 14 h40" fill="none" stroke={LIGHT} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <g transform="translate(246 122) scale(1.35)"><rect width="54" height="54" rx="14" fill={ACCENT} /><path d="M27 13 v28 M13 27 h28" stroke={LIGHT} strokeWidth="9" strokeLinecap="round" /></g>
    </>
  ),
  // The square every keeper draws.
  pairing: (
    <>
      <g transform={at(18, 78, 0.72)}><Snake /></g>
      <g transform={at(196, -8, 0.6)}><Snake /></g>
      {[[128, 66, LIGHT], [212, 66, MID], [128, 144, MID], [212, 144, INK]].map(([x, y, fill]) => <rect key={`${x}${y}`} x={x} y={y} width="78" height="72" rx="12" fill={fill} stroke={INK} strokeWidth="3" />)}
      <Egg x={167} y={102} scale={0.95} turn={-8} />
      <Egg x={251} y={102} scale={0.95} turn={6} />
      <Egg x={167} y={180} scale={0.95} turn={8} />
      <Egg x={251} y={180} scale={0.95} turn={-6} cracked />
    </>
  ),
  // The booklet, open at the photo page.
  passports: (
    <>
      <g transform="rotate(-6 180 116)">
        <rect x="52" y="34" width="128" height="164" rx="12" fill={INK} />
        <rect x="64" y="46" width="104" height="140" rx="6" fill="none" stroke={MID} strokeWidth="2.5" />
        <g transform={at(72, 54, 0.74)}><g className="tone-inverse"><Turtle /></g></g>
        <Lines x={86} y={160} widths={[60, 38]} color={MID} />
      </g>
      <g transform="rotate(5 240 120)">
        <rect x="176" y="32" width="140" height="168" rx="12" fill={LIGHT} stroke={INK} strokeWidth="4" />
        <rect x="190" y="48" width="58" height="62" rx="8" fill={MID} />
        <g transform={at(192, 50, 0.46)}><Gecko /></g>
        <Lines x={260} y={56} widths={[42, 30, 38, 26]} gap={14} />
        <Lines x={192} y={132} widths={[62, 48, 56]} gap={14} />
        <g transform="translate(266 126)" fill={INK}><path d="M0 0 h14 v14 h-14 Z M22 0 h14 v14 h-14 Z M0 22 h14 v14 h-14 Z" /><path d="M22 22 h6 v6 h-6 Z M31 29 h6 v7 h-6 Z M22 32 h5 v5 h-5 Z" /></g>
        <path d="M192 180 h96" stroke={ACCENT} strokeWidth="5" strokeDasharray="10 6" />
      </g>
    </>
  ),
  // Two price tags changing hands.
  offers: (
    <>
      <g transform="rotate(-10 130 90)"><path d="M40 90 L72 48 H214 a12 12 0 0 1 12 12 V120 a12 12 0 0 1 -12 12 H72 Z" fill={LIGHT} stroke={INK} strokeWidth="4" strokeLinejoin="round" /><circle cx="74" cy="90" r="8" fill={INK} /><Lines x={104} y={76} widths={[92, 60]} gap={24} /></g>
      <g transform="rotate(8 230 150)"><path d="M322 150 L290 108 H148 a12 12 0 0 0 -12 12 V180 a12 12 0 0 0 12 12 H290 Z" fill={INK} /><circle cx="288" cy="150" r="8" fill={LIGHT} /><g transform={at(146, 110, 0.66)}><g className="tone-inverse"><Snake /></g></g><path d="M236 140 h30 M236 160 h22" stroke={MID} strokeWidth="6" strokeLinecap="round" /></g>
      <circle cx="292" cy="54" r="24" fill={ACCENT} /><path d="M281 54 l8 9 l14 -17" fill="none" stroke={LIGHT} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // A shopfront.
  shop: (
    <>
      <rect x="66" y="84" width="228" height="116" rx="8" fill={LIGHT} stroke={INK} strokeWidth="4" />
      {[0, 1, 2, 3, 4, 5].map((index) => <path key={index} d={`M${54 + index * 42} 38 h42 v44 a21 18 0 0 1 -42 0 Z`} fill={index % 2 ? LIGHT : INK} stroke={INK} strokeWidth="4" strokeLinejoin="round" />)}
      <rect x="84" y="116" width="112" height="66" rx="6" fill={MID} stroke={INK} strokeWidth="4" />
      <g transform={at(102, 108, 0.66)}><Chameleon /></g>
      <path d="M220 200 V124 a10 10 0 0 1 10 -10 h36 a10 10 0 0 1 10 10 V200" fill={INK} /><circle cx="232" cy="160" r="4" fill={LIGHT} />
      <rect x="40" y="198" width="280" height="10" rx="5" fill={INK} />
    </>
  ),
  // The keeper's notebook and pen.
  tools: (
    <>
      <Card x={70} y={26} width={168} height={176} turn={-5}><g transform={at(16, 14, 0.5)}><Gecko /></g><Lines x={88} y={34} widths={[58, 42, 50]} gap={15} /><Lines x={24} y={100} widths={[118, 96, 110, 72]} gap={18} /></Card>
      <g transform="translate(212 40) rotate(24)"><path d="M0 0 h26 v104 l-13 30 l-13 -30 Z" fill={INK} /><path d="M0 0 h26 v18 h-26 Z" fill={ACCENT} /><path d="M0 104 h26 l-13 30 Z" fill={MID} /></g>
    </>
  ),
  // Side by side.
  compare: (
    <>
      <Card x={46} y={30} width={124} height={170} turn={-4} fill={MID}><g transform={at(10, 10, 0.86)}><Snake /></g><Lines x={22} y={132} widths={[80, 54]} color={INK} /></Card>
      <Card x={192} y={30} width={124} height={170} turn={4}><g transform={at(12, 10, 0.84)}><Lizard /></g><Lines x={22} y={132} widths={[62, 78]} /></Card>
    </>
  ),
  // A bell and someone listening for it.
  alerts: (
    <>
      <circle cx="180" cy="114" r="90" fill={MID} />
      <path d="M180 34 C140 34 128 66 128 98 C128 132 116 142 108 156 H252 C244 142 232 132 232 98 C232 66 220 34 180 34 Z" fill={LIGHT} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      <path d="M160 170 a20 18 0 0 0 40 0" fill={INK} /><circle cx="180" cy="29" r="9" fill={INK} />
      <g transform={at(136, 58, 0.74)}><Gecko /></g>
      <circle cx="240" cy="52" r="18" fill={ACCENT} />
    </>
  ),
  // Everyone at once, for the home page.
  home: (
    <>
      <circle cx="190" cy="118" r="98" fill={MID} />
      <g transform={at(116, 40, 1.3, 10)}><Gecko /></g>
      <g transform={at(8, 86, 1.02, -8)}><Snake /></g>
      <g transform={at(236, 98, 0.92, 24)}><Turtle /></g>
      <g transform={at(236, -8, 0.86)}><Chameleon /></g>
    </>
  ),
};

export default function SceneArt({ scene, className = '' }) {
  return (
    <svg viewBox="0 0 360 220" className={`scene-art ${className}`.trim()} aria-hidden="true" focusable="false">
      {SCENES[scene] ?? SCENES.home}
    </svg>
  );
}

// A pair of drawings for either side of something centred: the same circle and the same size, with two
// animals each, so the two sides weigh the same.
const SIDES = {
  left: (
    <>
      <g transform={at(66, 26, 1.35, 8)}><Gecko /></g>
      <g transform={at(14, 178, 1.15, -8)}><Snake /></g>
    </>
  ),
  right: (
    <>
      <g transform={at(56, 26, 1.35)}><Chameleon /></g>
      <g transform={at(94, 172, 1.15, 14)}><Turtle /></g>
    </>
  ),
};

export function SideArt({ side, className = '' }) {
  return (
    <svg viewBox="0 0 260 330" className={className} data-tone="moss" aria-hidden="true" focusable="false">
      <circle cx="130" cy="165" r="122" fill="var(--tone-bg)" />
      {SIDES[side]}
    </svg>
  );
}
