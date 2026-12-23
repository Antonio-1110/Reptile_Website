import './ActionPanels.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ContactLines from './ContactLines';
import { getContactPreview, isLoggedIn, requestSellerContact } from '../../../api/listingsApi';
import { Link } from 'react-router';

// "Contact seller" on a fixed-price listing. The seller's details are never shown (that's what
// scrapers are after); instead the buyer reviews their own details, we pass them on, and the seller
// gets in touch. Buyers of live animals can also ask for a feeding video, which the seller sends over
// LINE or another app with those details: videos aren't stored on the site.
export default function ContactSellerPanel({ listingId, category, onToast }) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(null);
  const [sent, setSent] = useState(false);
  const [wantsVideo, setWantsVideo] = useState(false);
  const [videoAsked, setVideoAsked] = useState(false);
  const canAskForVideo = category === 'live_animal';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const run = async (action) => {
    setError('');
    setLoading(true);
    try {
      await action();
    } catch (requestError) {
      setError(requestError.message || t('listingDetail.toasts.contactError'));
    } finally {
      setLoading(false);
    }
  };

  const openPreview = () => run(async () => {
    const result = await getContactPreview(listingId, category);
    setPreview(result.contact);
    setSent(result.already_sent);
    setVideoAsked(Boolean(result.wants_video));
  });

  const send = () => run(async () => {
    const video = canAskForVideo && wantsVideo;
    await requestSellerContact(listingId, category, { wantsVideo: video });
    setSent(true);
    setVideoAsked(video);
    onToast(t('listingDetail.contact.sentToast'));
  });

  const askForVideo = () => run(async () => {
    await requestSellerContact(listingId, category, { wantsVideo: true });
    setVideoAsked(true);
    onToast(t('listingVideo.askedToast'));
  });

  if (!isLoggedIn()) return <div className="action-panel-hint">{t('listingDetail.loginToContact')}</div>;

  if (!preview) {
    return (
      <>
        <button type="button" onClick={openPreview} disabled={loading} className="action-panel-primary">
          {loading ? t('auctions.pleaseWait') : t('listingDetail.contactSeller')}
        </button>
        {error && <p role="alert" className="action-panel-error">{error}</p>}
      </>
    );
  }

  return (
    <section className="action-panel-card">
      <div className="action-panel-heading">
        {sent ? t('listingDetail.contact.sentHeading') : t('listingDetail.contact.previewHeading')}
      </div>
      <p>{sent ? t('listingDetail.contact.sentIntro') : t('listingDetail.contact.previewIntro')}</p>
      <ContactLines contact={preview} />
      {sent && canAskForVideo && (videoAsked
        ? <p className="action-panel-small">{t('listingVideo.asked')}</p>
        : (
          <button type="button" className="action-panel-secondary" disabled={loading} onClick={askForVideo}>
            {t('listingVideo.askLater')}
          </button>
        ))}
      {sent && (
        <p className="action-panel-small">
          <Link to="/inquiries?role=buyer">{t('inquiries.viewSent')}</Link>
        </p>
      )}
      {!sent && (
        <>
          {canAskForVideo && (
            <label className="action-panel-check">
              <input type="checkbox" checked={wantsVideo} onChange={(event) => setWantsVideo(event.target.checked)} />
              <span>
                {t('listingVideo.askLabel')}
                <small>{t('listingVideo.askHint')}</small>
              </span>
            </label>
          )}
          <p className="action-panel-small">
            {t('listingDetail.contact.wrongDetails')} <Link to="/settings">{t('listingDetail.contact.editDetails')}</Link>
          </p>
          <div className="action-panel-row">
            <button type="button" className="action-panel-primary" disabled={loading} onClick={send}>
              {loading ? t('auctions.pleaseWait') : t('listingDetail.contact.send')}
            </button>
            <button type="button" className="action-panel-secondary" disabled={loading} onClick={() => setPreview(null)}>
              {t('auctions.keep')}
            </button>
          </div>
        </>
      )}
      {error && <p role="alert" className="action-panel-error">{error}</p>}
    </section>
  );
}
