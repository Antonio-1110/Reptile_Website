import './AuctionStats.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAuctionStats } from '../../api/auctionsApi';
import { formatMoney, formatPercent } from '../../utils/auctionFormat';

// A seller's auction results in one line: how many sold, for how much, against the starting price.
// Nothing until they've run an auction; a failed load just leaves it out.
export default function AuctionStats() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [stats, setStats] = useState(null);

  useEffect(() => {
    let active = true;
    getAuctionStats().then((result) => active && setStats(result)).catch(() => {});
    return () => { active = false; };
  }, []);

  if (!stats || (stats.ended === 0 && stats.active === 0)) return null;
  return (
    <section className="auction-stats" aria-labelledby="auction-stats-heading">
      <h2 id="auction-stats-heading">{t('auctionExtras.stats.heading')}</h2>
      {stats.active > 0 && <p>{t('auctionExtras.stats.active', { count: stats.active })}</p>}
      {stats.ended > 0 && (
        <p>
          {t('auctionExtras.stats.summary', {
            sold: stats.sold, ended: stats.ended,
            rate: formatPercent(stats.sellThrough ?? 0, language),
            total: formatMoney(stats.totalSold, 'TWD', language),
          })}
        </p>
      )}
      {stats.averageOverStart && (
        <p>{t('auctionExtras.stats.overStart', { ratio: formatPercent(stats.averageOverStart, language) })}</p>
      )}
    </section>
  );
}
