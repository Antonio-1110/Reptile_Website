import './FollowSellerButton.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { getMe, isLoggedIn } from '../../api/authApi';
import { setFollowing } from '../../api/sellerToolsApi';

// "Follow" on a seller's page: followers get an alert when the seller lists something new.
export default function FollowSellerButton({ sellerId, initialFollowing, initialCount }) {
  const { t } = useTranslation();
  const location = useLocation();
  const [following, setFollowingState] = useState(initialFollowing);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [isSelf, setIsSelf] = useState(false);
  const signedIn = isLoggedIn();

  useEffect(() => {
    if (!signedIn) return undefined;
    let active = true;
    getMe().then((me) => { if (active) setIsSelf(me.id === sellerId); }).catch(() => {});
    return () => { active = false; };
  }, [signedIn, sellerId]);

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await setFollowing(sellerId, !following);
      setFollowingState(result.following);
      setCount(result.follower_count);
    } catch (caught) {
      setError(caught.message || t('sellerTools.follow.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="follow-seller">
      {!isSelf && (signedIn ? (
        <button
          type="button"
          className={following ? 'follow-seller-button follow-seller-button--on' : 'follow-seller-button'}
          aria-pressed={following}
          onClick={toggle}
          disabled={busy}
        >
          {following ? t('sellerTools.follow.following') : t('sellerTools.follow.follow')}
        </button>
      ) : (
        <Link className="follow-seller-button" to={`/signin?next=${encodeURIComponent(location.pathname)}`}>
          {t('sellerTools.follow.follow')}
        </Link>
      ))}
      <span className="follow-seller-count">{t('sellerTools.follow.count', { count })}</span>
      {following && !isSelf && <span className="follow-seller-hint">{t('sellerTools.follow.hint')}</span>}
      {error && <p className="follow-seller-error" role="alert">{error}</p>}
    </div>
  );
}
