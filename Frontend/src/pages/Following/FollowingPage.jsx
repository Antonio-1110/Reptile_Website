import '../Tools/ToolPage.css';
import './Following.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { speciesTone } from '../../components/art/speciesArt';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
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
        <PageHero
          title={t('sellerTools.following.title')}
          lead={t('sellerTools.following.lead')}
          scene="shop"
          tone="plum"
          actions={sellers?.length > 0 && <Link to="/marketplace">{t('sellerTools.following.browse')}</Link>}
        />
        {error && <EmptyState tone="error" title={errorText(t, error)} />}
        {!error && sellers === null && <p role="status">{t('sellerTools.loading')}</p>}
        {sellers?.length === 0 && (
          <EmptyState
            scene="shop"
            color="plum"
            title={t('sellerTools.following.empty')}
            actions={<Link className="empty-state-primary" to="/marketplace">{t('sellerTools.following.browse')}</Link>}
          />
        )}
        {sellers?.length > 0 && (
          <ul className="tool-list">
            {sellers.map((seller) => {
              const name = seller.display_name || seller.username;
              return (
                <li key={seller.id} className="tool-card following-card">
                  <span className="following-avatar" data-tone={speciesTone(seller.username)} aria-hidden="true">{[...name][0]?.toUpperCase()}</span>
                  <div className="following-who">
                    <h2><Link className="tool-card-link" to={`/sellers/${seller.id}`}>{name}</Link></h2>
                    <div className="tool-meta">
                      <span>@{seller.username}</span>
                      {seller.verified_seller && <span className="tool-badge" data-tone="moss">{t('sellerProfile.verified')}</span>}
                    </div>
                  </div>
                  <div className="tool-actions">
                    <button type="button" onClick={() => unfollow(seller)}>{t('sellerTools.following.unfollow')}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
