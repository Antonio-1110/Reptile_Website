import './Deals.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getBuyerReviews } from '../../api/dealsApi';
import { formatDateTime } from '../../utils/auctionFormat';
import BuyerRecord from './BuyerRecord';

// "As a buyer" on someone's public page: what sellers who dealt with them said, and how many times they
// reserved something and never came. Shown only once there's something to show.
export default function BuyerReviewsSection({ accountId }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    getBuyerReviews(accountId).then((result) => active && setData(result)).catch(() => {});
    return () => { active = false; };
  }, [accountId]);

  if (!data || (data.reviews === 0 && data.completed_deals === 0)) return null;
  return (
    <section className="seller-reviews" aria-labelledby="buyer-reviews-heading">
      <h2 id="buyer-reviews-heading">{t('deals.buyerReviews.title')}</h2>
      <BuyerRecord record={data} />
      <ul className="deals-buyer-reviews">
        {data.results.map((review) => (
          <li key={review.id}>
            <p>
              <strong>{t('deals.review.stars', { count: review.rating })}</strong>
              {review.no_show && <> · <span className="deals-warning">{t('deals.buyerReviews.noShow')}</span></>}
            </p>
            {review.comment && <p>{review.comment}</p>}
            <p className="deals-muted">{t('deals.buyerReviews.by', { name: review.seller, date: formatDateTime(new Date(review.created_at), i18n.resolvedLanguage) })}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
