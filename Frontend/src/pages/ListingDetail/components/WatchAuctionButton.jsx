import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isLoggedIn } from '../../../api/authApi';
import { setWatching } from '../../../api/auctionsApi';

// Follow an auction: it goes on the Watching tab and the viewer is told an hour before it ends.
export default function WatchAuctionButton({ auction, onChanged }) {
  const { t } = useTranslation();
  const [watching, setWatchingState] = useState(auction.isWatching);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!isLoggedIn() || auction.isSeller) return null;

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await setWatching(auction.id, !watching);
      setWatchingState(updated.isWatching);
      onChanged?.();
    } catch (caught) {
      setError(caught.message || t('auctionExtras.watch.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="bid-panel-secondary bid-panel-watch" aria-pressed={watching} disabled={busy} onClick={toggle}>
        {watching ? t('auctionExtras.watch.stop') : t('auctionExtras.watch.start')}
      </button>
      {watching && <p className="bid-panel-hint">{t('auctionExtras.watch.note')}</p>}
      {error && <p className="bid-panel-error" role="alert">{error}</p>}
    </>
  );
}
