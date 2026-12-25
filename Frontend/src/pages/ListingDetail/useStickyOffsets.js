import { useLayoutEffect } from 'react';

// Measurements the page's sticky parts need, kept as CSS variables on the page: --header-height (the site
// header wraps onto more rows on narrow screens) and --side-height (a side column taller than the screen
// has to pin by its bottom edge, or its end would never come into view).
export default function useStickyOffsets(pageRef, sideRef, ready) {
  useLayoutEffect(() => {
    const page = pageRef.current;
    const side = sideRef.current;
    const header = document.querySelector('.header');
    if (!ready || !page) return undefined;
    const measure = () => {
      if (header) page.style.setProperty('--header-height', `${header.offsetHeight}px`);
      if (side) page.style.setProperty('--side-height', `${side.offsetHeight}px`);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    [header, side].filter(Boolean).forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [pageRef, sideRef, ready]);
}
