import './RecentlyViewed.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { listingPagePath } from '../../api/listingsApi';
import { formatMoney } from '../../utils/auctionFormat';
import { clearRecentlyViewed, readRecentlyViewed } from '../../utils/recentlyViewed';

// The listings this browser opened lately (localStorage), so a buyer can get back to them.
export default function RecentlyViewed() {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState(readRecentlyViewed);
  if (items.length === 0) return null;

  return (
    <section className="recently-viewed" aria-labelledby="recently-viewed-heading">
      <div className="recently-viewed-inner">
        <div className="recently-viewed-heading">
          <h2 id="recently-viewed-heading">{t('sellerTools.recent.heading')}</h2>
          <button type="button" className="recently-viewed-clear" onClick={() => { clearRecentlyViewed(); setItems([]); }}>
            {t('sellerTools.recent.clear')}
          </button>
        </div>
        <ul className="recently-viewed-list">
          {items.map((item) => (
            <li key={`${item.category}-${item.id}`}>
              <Link to={listingPagePath(item.id, item.category)} className="recently-viewed-item">
                {item.image ? <img src={item.image} alt="" loading="lazy" /> : <span className="recently-viewed-placeholder" aria-hidden="true" />}
                <span className="recently-viewed-title">{item.title}</span>
                {item.price != null && <span className="recently-viewed-price">{formatMoney(item.price, 'TWD', i18n.resolvedLanguage)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
