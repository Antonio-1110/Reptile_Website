import './ActionPanels.css';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ContactLines from './ContactLines';
import { getContactPreview, isLoggedIn, requestSellerContact } from '../../../api/listingsApi';
import { Link, useLocation } from 'react-router';

// "Contact seller" on a fixed-price listing. The seller's details are never shown (that's what
// scrapers are after); instead the buyer reviews their own details, we pass them on, and the seller
// gets in touch. Buyers of live animals can also ask for a feeding video, which the seller sends over
// LINE or another app with those details: videos aren't stored on the site.
export default function ContactSellerPanel({ listingId, category, onToast }) {
  const { t } = useTranslation();
  const location = useLocation();
  const [preview, setPreview] = useState(null);
  const [sent, setSent] = useState(false);
  const [wantsVideo, setWantsVideo] = useState(false);
  const [videoAsked, setVideoAsked] = useState(false);
  const [note, setNote] = useState('');
  const [sentNote, setSentNote] = useState('');
  const noteId = useId();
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
    setSentNote(result.message || '');
  });

  const send = () => run(async () => {
    const video = canAskForVideo && wantsVideo;
    await requestSellerContact(listingId, category, { wantsVideo: video, message: note.trim() });
    setSent(true);
    setVideoAsked(video);
    setSentNote(note.trim());
    onToast(t('listingDetail.contact.sentToast'));
  });

  const askForVideo = () => run(async () => {
    await requestSellerContact(listingId, category, { wantsVideo: true });
    setVideoAsked(true);
    onToast(t('listingVideo.askedToast'));
  });

  if (!isLoggedIn()) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Link className="action-panel-primary action-panel-link" to={`/signin?next=${next}`}>{t('listingDetail.loginToContact')}</Link>;
  }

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
      {sent && sentNote && (
        <p className="action-panel-small">{t('siteExtras.inquiryNote.sent')} <q>{sentNote}</q></p>
      )}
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
          <label htmlFor={noteId} className="action-panel-label">{t('siteExtras.inquiryNote.label')}</label>
          <textarea
            id={noteId}
            className="action-panel-input"
            rows={3}
            maxLength={500}
            value={note}
            placeholder={t('siteExtras.inquiryNote.placeholder')}
            onChange={(event) => setNote(event.target.value)}
          />
          <p className="action-panel-small">{t('siteExtras.inquiryNote.hint')}</p>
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
