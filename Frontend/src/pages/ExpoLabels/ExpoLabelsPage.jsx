import './ExpoLabelsPage.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import EmptyState from '../../components/ui/EmptyState';
import Skeleton from '../../components/ui/Skeleton';
import BackLink from '../../components/ui/BackLink';
import { getMyListings, listingPagePath } from '../../api/listingsApi';
import { errorText, toErrorState } from '../../utils/errorState';
import { formatMoney } from '../../utils/auctionFormat';
import useGeneNames from '../../hooks/useGeneNames';
import { LABELS_PER_SHEET, layoutSheets, qrCodePath, sexNotation, sexWordKey } from '../../utils/expoLabels';

// 210 mm at the CSS 96 dpi: the preview shrinks the real-size sheet to fit narrow screens.
const SHEET_WIDTH_PX = (210 / 25.4) * 96;

const keyOf = (listing) => `${listing.category}-${listing.id}`;

// Only listings a stranger can open get a label: a hidden one, or one waiting on a species review,
// would send whoever scans the code to a "not found" page.
const isPrintable = (listing) => listing.status !== 'sold' && !listing.is_hidden && !listing.species_review;

function QrCode({ url, label }) {
  const { size, d } = useMemo(() => qrCodePath(url), [url]);
  return (
    <svg className="expo-label-qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

function ExpoLabel({ listing, showPrice }) {
  const { t, i18n } = useTranslation();
  const geneText = useGeneNames();
  const url = `${window.location.origin}${listingPagePath(listing.id, listing.category)}`;
  const isAnimal = listing.category === 'live_animal';
  const genes = isAnimal ? (listing.genes || []) : [];
  const price = showPrice && listing.price != null ? formatMoney(listing.price, 'TWD', i18n.resolvedLanguage) : '';

  return (
    <article className="expo-label">
      <div className="expo-label-text">
        <p className="expo-label-title">{listing.title}</p>
        {genes.length > 0 && <p className="expo-label-genes">{genes.map(geneText).join(' / ')}</p>}
        {isAnimal && (
          <p className="expo-label-sex">
            <strong>{sexNotation(listing.sex)}</strong> {t(`expoLabels.sex.${sexWordKey(listing.sex)}`)}
          </p>
        )}
        <div className="expo-label-bottom">
          {price && <p className="expo-label-price"><span>{price}</span></p>}
          {listing.seller?.username && <p className="expo-label-seller">@{listing.seller.username}</p>}
        </div>
      </div>
      <figure className="expo-label-qr">
        <QrCode url={url} label={t('expoLabels.qrAlt', { title: listing.title })} />
        <figcaption>{t('expoLabels.scan')}</figcaption>
      </figure>
    </article>
  );
}

function LabelSheets({ sheets, showPrice }) {
  return (
    <div className="expo-sheets">
      {sheets.map((slots, sheetIndex) => (
        <div className="expo-sheet" key={sheetIndex}>
          {slots.map((listing, slotIndex) => (listing
            ? <ExpoLabel key={keyOf(listing)} listing={listing} showPrice={showPrice} />
            : <div key={`blank-${slotIndex}`} className="expo-label expo-label--blank" aria-hidden="true" />))}
        </div>
      ))}
    </div>
  );
}

// Fits the real-size sheets to the width of the page on screen; printing ignores the zoom.
function useSheetZoom() {
  const ref = useRef(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setZoom(Math.min(1, entry.contentRect.width / SHEET_WIDTH_PX));
    });
    observer.observe(element);
    return () => observer.disconnect();
  });
  return [ref, zoom];
}

export default function ExpoLabelsPage() {
  const { t } = useTranslation();
  const [listings, setListings] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [showPrice, setShowPrice] = useState(true);
  const [skip, setSkip] = useState(0);
  const [previewRef, zoom] = useSheetZoom();

  const load = () => {
    setError(null);
    setListings(null);
    getMyListings()
      .then((items) => {
        const printable = items.filter(isPrintable);
        setListings(printable);
        // Start with what's actually for sale; reserved animals are usually not on the table.
        setSelected(new Set(printable.filter((item) => item.status !== 'reserved').map(keyOf)));
      })
      .catch((loadError) => setError(toErrorState(loadError, 'expoLabels.loadError')));
  };

  useEffect(load, []);

  const chosen = (listings || []).filter((listing) => selected.has(keyOf(listing)));
  const sheets = layoutSheets(chosen, skip);

  const toggle = (listing) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(keyOf(listing))) next.delete(keyOf(listing));
    else next.add(keyOf(listing));
    return next;
  });

  return (
    <div className="expo-labels-page">
      <div className="expo-labels-inner">
        <div className="expo-labels-controls">
          <BackLink to="/my-listings">{t('expoLabels.back')}</BackLink>
          <h1>{t('expoLabels.title')}</h1>
          <p className="expo-labels-intro">{t('expoLabels.intro')}</p>

          {error && (
            <EmptyState
              tone="error"
              title={errorText(t, error)}
              actions={<button type="button" onClick={load}>{t('listings.retry')}</button>}
            />
          )}

          {!error && listings === null && (
            <div aria-hidden="true" className="expo-labels-skeleton">
              <p className="sr-only" role="status">{t('expoLabels.loading')}</p>
              {[0, 1, 2].map((index) => <Skeleton key={index} style={{ width: '100%', height: '2.5rem' }} />)}
            </div>
          )}

          {!error && listings?.length === 0 && (
            <EmptyState
              title={t('expoLabels.empty')}
              actions={<Link to="/postinput" className="empty-state-primary">{t('expoLabels.emptyAction')}</Link>}
            >
              {t('expoLabels.emptyBody')}
            </EmptyState>
          )}

          {listings?.length > 0 && (
            <>
              <fieldset className="expo-labels-picker">
                <legend>{t('expoLabels.pick')}</legend>
                <div className="expo-labels-picker-actions">
                  <button type="button" onClick={() => setSelected(new Set(listings.map(keyOf)))}>{t('expoLabels.selectAll')}</button>
                  <button type="button" onClick={() => setSelected(new Set())}>{t('expoLabels.selectNone')}</button>
                </div>
                <ul>
                  {listings.map((listing) => (
                    <li key={keyOf(listing)}>
                      <label>
                        <input type="checkbox" checked={selected.has(keyOf(listing))} onChange={() => toggle(listing)} />
                        <span>{listing.title}</span>
                        {listing.status === 'reserved' && <span className="expo-labels-reserved">{t('listingStatus.reserved')}</span>}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>

              <div className="expo-labels-options">
                <label className="expo-labels-check">
                  <input type="checkbox" checked={showPrice} onChange={(event) => setShowPrice(event.target.checked)} />
                  <span>{t('expoLabels.showPrice')}</span>
                </label>
                <label className="expo-labels-skip">
                  <span>{t('expoLabels.skip')}</span>
                  <input
                    type="number"
                    min="0"
                    max={LABELS_PER_SHEET - 1}
                    inputMode="numeric"
                    value={skip}
                    onChange={(event) => setSkip(event.target.value)}
                  />
                </label>
                <p className="expo-labels-hint">{t('expoLabels.skipHint')}</p>
              </div>

              <div className="expo-labels-print">
                <p role="status">
                  {chosen.length === 0
                    ? t('expoLabels.noneChosen')
                    : t('expoLabels.summary', { count: chosen.length, sheets: t('expoLabels.sheets', { count: sheets.length }) })}
                </p>
                <button type="button" className="expo-labels-print-button" disabled={chosen.length === 0} onClick={() => window.print()}>
                  {t('expoLabels.print')}
                </button>
                <p className="expo-labels-hint">{t('expoLabels.printHint')}</p>
              </div>
            </>
          )}
        </div>

        {chosen.length > 0 && (
          <div className="expo-labels-preview" ref={previewRef}>
            <h2 className="sr-only">{t('expoLabels.preview')}</h2>
            <div style={{ zoom }}>
              <LabelSheets sheets={sheets} showPrice={showPrice} />
            </div>
          </div>
        )}
      </div>

      {/* A second copy straight under <body> is what prints, so nothing else on the page (header,
          footer, the form, their margins) can add blank pages or push the stickers out of line.
          The <style> sets the paper only while this page is open, not for printing other pages. */}
      {chosen.length > 0 && createPortal(
        <div className="expo-print-root" aria-hidden="true">
          <style>{'@page { size: A4; margin: 0; }'}</style>
          <LabelSheets sheets={sheets} showPrice={showPrice} />
        </div>,
        document.body,
      )}
    </div>
  );
}
