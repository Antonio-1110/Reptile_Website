import './CategoryStrip.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import useFeature from '../../hooks/useFeature';
import { visibleSections } from './navLinks';

// The header's second row: every section of the site, one click away, grouped into the marketplace,
// learning pages and local help. Hidden on phones, which have the tab bar and the Explore page instead;
// it scrolls sideways when a window is too narrow for all of it.
export default function CategoryStrip() {
  const { t } = useTranslation();
  const location = useLocation();
  const auctionsOn = useFeature('auctions');
  const sections = visibleSections((name) => name === 'auctions' && auctionsOn);
  // Which ends have more links past them, so a fade there shows the row scrolls.
  const rowRef = useRef(null);
  const [more, setMore] = useState({ start: false, end: false });
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const update = () => setMore({
      start: row.scrollLeft > 1,
      end: row.scrollLeft + row.clientWidth < row.scrollWidth - 1,
    });
    update();
    row.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(row);
    return () => {
      row.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [auctionsOn]);
  // Keep the current page's link in view when the row is scrolled sideways.
  useEffect(() => {
    rowRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [location.pathname, location.search]);

  return (
    <nav className="categoryStrip" aria-label={t('navBar.sectionsLabel')}>
      <div ref={rowRef} className={`categoryStripInner${more.start ? ' has-more-start' : ''}${more.end ? ' has-more-end' : ''}`}>
        {sections.map((section) => (
          <ul key={section.key} className="categoryStripGroup" aria-label={t(`navBar.sections.${section.key}`)}>
            {section.links.map((link) => {
              const current = link.match(location);
              return (
                <li key={link.key}>
                  <Link to={link.to} className="categoryStripLink" aria-current={current ? 'page' : undefined}>
                    {t(`navBar.links.${link.key}`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        ))}
      </div>
    </nav>
  );
}
