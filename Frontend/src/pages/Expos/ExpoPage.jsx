import '../Tools/ToolPage.css';
import './Expos.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getExpoPickups } from '../../api/keeperToolsApi';
import { getExpos } from '../../api/sellerToolsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import BackLink from '../../components/ui/BackLink';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import usePageMeta from '../../hooks/usePageMeta';
import { formatMoney } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import { expoDates, expoName } from '../../utils/expoName';

// One expo and the listings sellers will bring to it, so buyers can arrange to collect there.
export default function ExpoPage({ expoId }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [expo, setExpo] = useState(undefined);
  const [pickups, setPickups] = useState(null);
  const [error, setError] = useState(null);
  usePageMeta(expo ? expoName(expo, language) : t('sellerTools.expos.title'));

  useEffect(() => {
    setError(null);
    getExpos()
      .then((expos) => setExpo(expos.find((item) => item.id === expoId) || null))
      .catch((caught) => setError(toErrorState(caught, 'sellerTools.expos.loadError')));
    getExpoPickups({ expo: expoId }).then(setPickups).catch(() => setPickups([]));
  }, [expoId]);

  const back = <BackLink to="/expos">{t('expoPage.back')}</BackLink>;
  if (error || expo === null) {
    return (
      <div className="tool-page"><div className="tool-page-inner">
        {back}
        <EmptyState tone="error" title={error ? errorText(t, error) : t('expoPage.notFound')} actions={<Link className="empty-state-primary" to="/expos">{t('expoPage.back')}</Link>} />
      </div></div>
    );
  }
  if (expo === undefined) return <div className="tool-page"><div className="tool-page-inner"><p className="tool-meta" role="status">{t('sellerTools.loading')}</p></div></div>;

  const where = [expo.venue, expo.city && getLocationLabel(t, getLocationKey(expo.city) || expo.city)].filter(Boolean).join(' · ');

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        {back}
        <PageHero
          title={expoName(expo, language)}
          lead={`${expoDates(expo, language)}${where ? ` · ${where}` : ''}`}
          scene="expos"
          tone="teal"
          actions={expo.url ? <a href={expo.url} target="_blank" rel="noopener noreferrer">{t('sellerTools.expos.organiser')}</a> : null}
        />
        <section aria-labelledby="expo-pickups">
          <SectionHeading id="expo-pickups" title={t('expoPage.pickupsTitle')} count={pickups?.length || undefined} />
          <p className="tool-meta">{t('expoPage.pickupsHint')}</p>
          {pickups === null && <p className="tool-meta" role="status">{t('sellerTools.loading')}</p>}
          {pickups?.length === 0 && (
            <EmptyState scene="expos" color="teal" title={t('expoPage.empty')} actions={<Link className="empty-state-primary" to="/my-listings">{t('expoPage.sellerAction')}</Link>}>
              {t('expoPage.emptyHint')}
            </EmptyState>
          )}
          {pickups?.length > 0 && (
            <ul className="tool-list expo-pickups">
              {pickups.map((pickup) => (
                <li key={pickup.id} className="tool-card expo-pickup">
                  <div className="expo-pickup-picture">
                    {pickup.listing.thumbnail ? <img src={pickup.listing.thumbnail} alt="" loading="lazy" /> : <SpeciesTile name={pickup.listing.speciesName} />}
                  </div>
                  <div className="expo-pickup-body">
                    <h3><Link className="tool-card-link" to={pickup.listing.path}>{pickup.listing.title}</Link></h3>
                    <div className="tool-meta">
                      {pickup.listing.price !== null && <span>{formatMoney(Number(pickup.listing.price), 'TWD', language)}</span>}
                      <span>@{pickup.seller}</span>
                    </div>
                    {pickup.listing.status === 'reserved' && <span className="tool-badge" data-tone="amber">{t('expoPage.reserved')}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
