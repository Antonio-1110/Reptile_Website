import '../Tools/ToolPage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getFollowing, setFollowing } from '../../api/sellerToolsApi';
import { errorText, toErrorState } from '../../utils/errorState';

// The sellers the user follows; each new listing from them brings an alert.
export default function FollowingPage() {
  const { t } = useTranslation();
  const [sellers, setSellers] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getFollowing().then(setSellers).catch((caught) => setError(toErrorState(caught, 'sellerTools.following.loadError')));
  }, []);

  const unfollow = async (seller) => {
    try {
      await setFollowing(seller.id, false);
      setSellers((current) => current.filter((item) => item.id !== seller.id));
    } catch (caught) {
      setError(toErrorState(caught, 'sellerTools.follow.error'));
    }
  };

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <h1>{t('sellerTools.following.title')}</h1>
        <p className="tool-page-lead">{t('sellerTools.following.lead')}</p>
        {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
        {!error && sellers === null && <p role="status">{t('sellerTools.loading')}</p>}
        {sellers?.length === 0 && (
          <p className="tool-page-lead">{t('sellerTools.following.empty')} <Link to="/marketplace">{t('sellerTools.following.browse')}</Link></p>
        )}
        <ul className="tool-list">
          {sellers?.map((seller) => (
            <li key={seller.id} className="tool-card">
              <h2><Link to={`/sellers/${seller.id}`}>{seller.display_name || seller.username}</Link></h2>
              <div className="tool-meta">
                <span>@{seller.username}</span>
                {seller.verified_seller && <span className="tool-badge">{t('sellerProfile.verified')}</span>}
              </div>
              <div className="tool-actions">
                <button type="button" onClick={() => unfollow(seller)}>{t('sellerTools.following.unfollow')}</button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
