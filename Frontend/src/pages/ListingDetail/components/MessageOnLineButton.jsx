import './ActionPanels.css';
import '../../../components/listings/ShareToLineButton.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isLoggedIn, openLineChat } from '../../../api/listingsApi';

// "Message seller on LINE", for sellers who turned it on. The LINE ID is fetched only when a signed-in
// buyer taps the button (the listing itself says only whether it's offered), then LINE opens the chat.
export default function MessageOnLineButton({ listingId, category }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isLoggedIn()) return <p className="action-panel-hint">{t('lineChat.signInFirst')}</p>;

  const open = async () => {
    setError('');
    setLoading(true);
    try {
      const url = await openLineChat(listingId, category);
      // Navigating (rather than window.open after the request) isn't caught by popup blockers, and on
      // phones hands straight over to the LINE app.
      window.location.assign(url);
    } catch (requestError) {
      setError(requestError.message || t('lineChat.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button type="button" className="share-line-button action-panel-line" onClick={open} disabled={loading}>
        <span className="share-line-mark" aria-hidden="true">LINE</span>
        <span>{loading ? t('auctions.pleaseWait') : t('lineChat.button')}</span>
      </button>
      {error && <p role="alert" className="action-panel-error">{error}</p>}
    </>
  );
}
