import '../Tools/ToolPage.css';
import './ComparePage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getListing, getSexKey, listingPagePath } from '../../api/listingsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import { getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import useCompareList from '../../hooks/useCompareList';
import usePageMeta from '../../hooks/usePageMeta';
import { formatMoney } from '../../utils/auctionFormat';
import useGeneNames from '../../hooks/useGeneNames';
import { clearCompare, removeFromCompare } from '../../utils/compareList';
import { StarIcon } from '../../components/ui/Icons';

// Side-by-side comparison of up to four animals the buyer picked with "Compare" on their pages. Each
// is loaded from the public listing API, so it shows exactly what the listing page shows.
export default function ComparePage() {
  const { t, i18n } = useTranslation();
  const geneText = useGeneNames();
  const language = i18n.resolvedLanguage;
  const ids = useCompareList();
  const [listings, setListings] = useState({});
  const [failed, setFailed] = useState([]);
  usePageMeta(t('compare.title'));

  useEffect(() => {
    let cancelled = false;
    const missing = ids.filter((id) => !listings[id] && !failed.includes(id));
    if (!missing.length) return undefined;
    Promise.allSettled(missing.map((id) => getListing(id))).then((results) => {
      if (cancelled) return;
      const loaded = {};
      const notLoaded = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') loaded[missing[index]] = result.value;
        // A listing that's gone (404) leaves the list; anything else may load next time.
        else if (result.reason?.status === 404) removeFromCompare(missing[index]);
        else notLoaded.push(missing[index]);
      });
      setListings((current) => ({ ...current, ...loaded }));
      setFailed((current) => [...current, ...notLoaded]);
    });
    return () => { cancelled = true; };
  }, [ids, listings, failed]);

  const shown = ids.map((id) => listings[id]).filter(Boolean);
  const loading = ids.some((id) => !listings[id] && !failed.includes(id));
  const missing = t('listingDetail.notProvided');
  const or = (value, format) => (value == null || value === '' ? missing : format(value));

  const rows = [
    [t('compare.rows.price'), (item) => (
      item.isRehoming ? t('rehoming.free') : item.price == null ? t('lineShare.priceOnRequest') : (
        <>
          {item.clutch.length ? t('clutch.fromPrice', { price: formatMoney(item.price, 'TWD', language) }) : formatMoney(item.price, 'TWD', language)}
          {item.priceWas && !item.clutch.length && <span className="compare-was"> {t('priceDrop.was', { price: formatMoney(item.priceWas, 'TWD', language) })}</span>}
        </>
      )
    )],
    [t('compare.rows.status'), (item) => t(item.status === 'available' ? 'listingDetail.forSale' : `listingStatus.${item.status}`)],
    [t('createListing.basic.species'), (item) => or(item.species, (value) => getSpeciesLabel(t, value))],
    [t('compare.rows.morph'), (item) => (item.genes.length ? item.genes.map(geneText).join(' / ') : missing)],
    [t('listingDetail.sex'), (item) => (item.clutch.length ? t('clutch.clutchFactValue', { count: item.clutch.length }) : t(`createListing.sex.${getSexKey(item.sex)}`))],
    [t('createListing.biological.lifeStage'), (item) => or(item.lifeStage, (value) => t(`createListing.lifeStages.${value}`))],
    [t('listingDetail.age'), (item) => or(item.ageYears, (value) => t('listingDetail.ageValue', { value }))],
    [t('listingDetail.weight'), (item) => or(item.weight, (value) => t('listingDetail.weightValue', { value }))],
    [t('listingDetail.size'), (item) => or(item.size, (value) => t('listingDetail.sizeValue', { value }))],
    [t('createListing.biological.diet'), (item) => (item.diets?.length ? item.diets.map((diet) => t(`createListing.diets.${diet}`)).join(t('listingDetail.listSeparator')) : missing)],
    [t('filters.location'), (item) => getLocationLabel(t, item.location)],
    [t('listingDetail.shipping'), (item) => (item.shippingMethods.length
      ? item.shippingMethods.map((method) => t(`createListing.shipping.${method}`)).join(t('listingDetail.listSeparator')) : missing)],
    [t('listingDetail.seller'), (item) => (
      <>
        {item.seller}
        <span className="compare-sub">{item.reviewCount > 0 ? <><StarIcon /> {t('sellerProfile.rating', { rating: item.rating.toFixed(1), count: item.reviewCount })}</> : t('sellerProfile.noReviews')}</span>
      </>
    )],
  ];

  return (
    <div className="tool-page">
      <div className="tool-page-inner compare-page-inner">
        <PageHero
          title={t('compare.title')}
          lead={t('compare.lead')}
          scene="compare"
          tone="moss"
          actions={shown.length > 0 && (
            <>
              <Link to="/marketplace">{t('sellerTools.following.browse')}</Link>
              <button type="button" onClick={clearCompare}>{t('compare.clear')}</button>
            </>
          )}
        />
        {ids.length === 0 && (
          <EmptyState
            scene="compare"
            title={t('compare.empty')}
            actions={<Link className="empty-state-primary" to="/marketplace">{t('sellerTools.following.browse')}</Link>}
          />
        )}
        {loading && <p role="status">{t('sellerTools.loading')}</p>}
        {failed.length > 0 && <p className="tool-error" role="alert">{t('compare.loadError')}</p>}
        {shown.length > 0 && (
          <>
            <div className="compare-table-wrap" tabIndex={0} role="region" aria-label={t('compare.tableLabel')}>
              <table className="compare-table" style={{ '--compare-count': shown.length }}>
                <thead>
                  <tr>
                    <td />
                    {shown.map((item) => (
                      <th key={item.id} scope="col">
                        <Link to={listingPagePath(item.id)} className="compare-head-link">
                          {item.thumbnail || item.image
                            ? <img src={item.thumbnail || item.image} alt="" className="compare-photo" />
                            : <SpeciesTile name={item.species} className="compare-photo" />}
                          <span>{item.title}</span>
                        </Link>
                        <button type="button" className="compare-remove" onClick={() => removeFromCompare(item.id)}>
                          {t('compare.remove')}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([label, render]) => (
                    <tr key={label} className={label === t('compare.rows.price') ? 'is-price' : undefined}>
                      <th scope="row">{label}</th>
                      {shown.map((item) => <td key={item.id}>{render(item)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
