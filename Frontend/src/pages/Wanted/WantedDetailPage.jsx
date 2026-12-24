import '../Tools/ToolPage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { getMyListings } from '../../api/listingsApi';
import { deleteWanted, getWanted, getWantedReplies, replyToWanted, reportWanted, setWantedStatus } from '../../api/sellerToolsApi';
import ReportDialog from '../../components/trust/ReportDialog';
import BackLink from '../../components/ui/BackLink';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import { formatDate, formatMoney } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';

function ReplyForm({ adId, onSent }) {
  const { t } = useTranslation();
  const [message, setMessage] = useState('');
  const [listingKey, setListingKey] = useState('');
  const [listings, setListings] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getMyListings()
      .then((all) => setListings(all.filter((item) => !item.is_hidden && ['available', 'reserved'].includes(item.status || 'available'))))
      .catch(() => {});
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (!message.trim()) {
      setError(t('sellerTools.wanted.messageRequired'));
      return;
    }
    setSending(true);
    setError('');
    try {
      await replyToWanted(adId, { message: message.trim(), listingKey });
      onSent();
    } catch (caught) {
      setError(caught.message || t('sellerTools.wanted.replyError'));
      setSending(false);
    }
  };

  return (
    <form className="tool-card tool-form" onSubmit={submit} noValidate>
      <h2>{t('sellerTools.wanted.replyTitle')}</h2>
      <label>
        <span>{t('sellerTools.wanted.messageLabel')}</span>
        <textarea rows={4} maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} />
      </label>
      {listings.length > 0 && (
        <label>
          <span>{t('sellerTools.wanted.listingLabel')}</span>
          <select value={listingKey} onChange={(event) => setListingKey(event.target.value)}>
            <option value="">{t('sellerTools.wanted.noListing')}</option>
            {listings.map((item) => (
              <option key={`${item.category}-${item.id}`} value={`${item.category}-${item.id}`}>{item.title}</option>
            ))}
          </select>
        </label>
      )}
      <p className="tool-page-lead">{t('sellerTools.wanted.replyPrivacy')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      <div className="tool-actions">
        <button type="submit" disabled={sending}>{sending ? t('sellerTools.saving') : t('sellerTools.wanted.send')}</button>
      </div>
    </form>
  );
}

export default function WantedDetailPage({ adId }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const signedIn = isLoggedIn();
  const [ad, setAd] = useState(null);
  const [error, setError] = useState(null);
  const [replies, setReplies] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportMessage, setReportMessage] = useState('');

  useEffect(() => {
    let active = true;
    getWanted(adId)
      .then((loaded) => {
        if (!active) return;
        setAd(loaded);
        if (loaded.isMine) getWantedReplies(adId).then((rows) => active && setReplies(rows)).catch(() => {});
      })
      .catch((caught) => active && setError(caught.status === 404 ? 'notFound' : toErrorState(caught, 'sellerTools.wanted.loadError')));
    return () => { active = false; };
  }, [adId]);

  if (error) {
    return (
      <div className="tool-page"><div className="tool-page-inner">
        <BackLink to="/wanted">{t('sellerTools.wanted.back')}</BackLink>
        <p className="tool-error" role="alert">{error === 'notFound' ? t('sellerTools.wanted.notFound') : errorText(t, error)}</p>
      </div></div>
    );
  }
  if (!ad) return <div className="tool-page"><div className="tool-page-inner"><p role="status">{t('sellerTools.loading')}</p></div></div>;

  const toggleStatus = async () => {
    setBusy(true);
    setActionError('');
    try {
      setAd(await setWantedStatus(ad.id, ad.status === 'open' ? 'closed' : 'open'));
    } catch (caught) {
      setActionError(caught.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(t('sellerTools.wanted.confirmDelete'))) return;
    setBusy(true);
    try {
      await deleteWanted(ad.id);
      navigate('/wanted');
    } catch (caught) {
      setActionError(caught.message);
      setBusy(false);
    }
  };

  const submitReport = async (report) => {
    const result = await reportWanted(ad.id, report);
    setReporting(false);
    setReportMessage(result.detail);
  };

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <BackLink to="/wanted">{t('sellerTools.wanted.back')}</BackLink>
        <article className="tool-card">
          <h1>{ad.title}</h1>
          <div className="tool-meta">
            {ad.speciesName && <span>{getSpeciesLabel(t, ad.speciesName)}</span>}
            {ad.budgetMax != null && <span>{t('sellerTools.wanted.budget', { amount: formatMoney(ad.budgetMax, 'TWD', i18n.resolvedLanguage) })}</span>}
            <span>{getLocationLabel(t, getLocationKey(ad.location) || ad.location)}</span>
            <span>@{ad.buyer}</span>
            <span>{formatDate(new Date(ad.createdAt), i18n.resolvedLanguage)}</span>
            {ad.status === 'closed' && <span className="tool-badge">{t('sellerTools.wanted.closed')}</span>}
          </div>
          {ad.description && <p style={{ whiteSpace: 'pre-line' }}>{ad.description}</p>}
        </article>

        {ad.isMine && (
          <>
            <div className="tool-actions">
              <button type="button" onClick={toggleStatus} disabled={busy}>
                {ad.status === 'open' ? t('sellerTools.wanted.close') : t('sellerTools.wanted.reopen')}
              </button>
              <button type="button" onClick={remove} disabled={busy}>{t('sellerTools.wanted.delete')}</button>
            </div>
            {actionError && <p className="tool-error" role="alert">{actionError}</p>}
            <section aria-labelledby="wanted-replies">
              <h2 id="wanted-replies">{t('sellerTools.wanted.repliesTitle')}</h2>
              {replies === null && <p role="status">{t('sellerTools.loading')}</p>}
              {replies?.length === 0 && <p className="tool-page-lead">{t('sellerTools.wanted.noReplies')}</p>}
              <ul className="tool-list">
                {replies?.map((reply) => (
                  <li key={reply.id} className="tool-card">
                    <div className="tool-meta">
                      <Link to={`/sellers/${reply.seller_id}`}>@{reply.seller}</Link>
                      <span>{formatDate(new Date(reply.created_at), i18n.resolvedLanguage)}</span>
                    </div>
                    <p style={{ whiteSpace: 'pre-line' }}>{reply.message}</p>
                    {reply.listing && <p><Link to={reply.listing.path}>{t('sellerTools.wanted.seeListing', { title: reply.listing.title })}</Link></p>}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        {!ad.isMine && ad.status === 'open' && (
          ad.replied ? <p className="tool-success" role="status">{t('sellerTools.wanted.youReplied')}</p>
            : signedIn ? <ReplyForm adId={ad.id} onSent={() => setAd({ ...ad, replied: true })} />
              : <Link to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('sellerTools.wanted.signInToReply')}</Link>
        )}

        {!ad.isMine && signedIn && (
          <div className="tool-actions">
            <button type="button" onClick={() => setReporting(true)}>{t('siteExtras.wantedReport.button')}</button>
          </div>
        )}
        {reportMessage && <p className="tool-success" role="status">{reportMessage}</p>}
        {reporting && (
          <ReportDialog title={t('siteExtras.wantedReport.title', { title: ad.title })} onSubmit={submitReport} onClose={() => setReporting(false)} />
        )}
      </div>
    </div>
  );
}
