import { useMemo } from 'react';
import { qrCodePath } from '../../utils/expoLabels';

// A QR code drawn as one SVG path (same encoder as the expo labels), so it prints sharp.
export default function QrCode({ text, label, size = 160 }) {
  const { size: modules, d } = useMemo(() => qrCodePath(text, 2), [text]);
  return (
    <svg className="passport-qr" width={size} height={size} viewBox={`0 0 ${modules} ${modules}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={modules} height={modules} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
