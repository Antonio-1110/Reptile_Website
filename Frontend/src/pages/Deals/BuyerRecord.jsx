import { useTranslation } from 'react-i18next';

// A buyer's track record, for a seller deciding on an offer: sellers' ratings, no-shows, completed deals.
export default function BuyerRecord({ record }) {
  const { t } = useTranslation();
  if (!record) return null;
  return (
    <p className="deals-buyer-record">
      {record.reviews > 0
        ? t('deals.buyerRecord.rating', { rating: Number(record.rating).toFixed(1), count: record.reviews })
        : t('deals.buyerRecord.noReviews')}
      {' · '}{t('deals.buyerRecord.completed', { count: record.completed_deals })}
      {record.no_shows > 0 && <strong className="deals-warning"> · {t('deals.buyerRecord.noShows', { count: record.no_shows })}</strong>}
    </p>
  );
}
