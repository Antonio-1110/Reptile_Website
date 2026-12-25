import './HeroPhoto.css';
import { useEffect, useRef, useState } from 'react';
import { MAX_CROP, cropToFill } from './photoFit';

// The listing's large photo. It fills its frame when that hides little of the picture; otherwise (a tall
// photo on a wide screen) the whole photo shows, because cutting off half an animal helps nobody.
// Clicking always opens the full photo.
export default function HeroPhoto({ src, alt, onExpand }) {
  const frameRef = useRef(null);
  const [photo, setPhoto] = useState({ src: null, ratio: null });
  // From the first photo only, so flicking through a gallery doesn't move the page (and the thumbnails).
  const [frameRatio, setFrameRatio] = useState(null);
  const [boxRatio, setBoxRatio] = useState(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => frame.offsetHeight && setBoxRatio(frame.offsetWidth / frame.offsetHeight));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const handleLoad = ({ currentTarget: { naturalWidth, naturalHeight } }) => {
    if (!naturalWidth || !naturalHeight) return;
    const ratio = naturalWidth / naturalHeight;
    setPhoto({ src, ratio });
    setFrameRatio((current) => current ?? ratio);
  };

  const fills = photo.src === src && boxRatio !== null && cropToFill(photo.ratio, boxRatio) <= MAX_CROP;

  return (
    <div ref={frameRef} className="hero-photo" style={frameRatio ? { '--photo-ratio': frameRatio } : undefined}>
      <button
        type="button"
        className={`hero-photo-button${fills ? '' : ' is-whole'}`}
        style={{ '--photo': `url(${JSON.stringify(src)})` }}
        onClick={onExpand}
      >
        <img className="hero-photo-image listing-detail-hero-image" src={src} alt={alt} onLoad={handleLoad} />
      </button>
    </div>
  );
}
