import '../Tools/ToolPage.css';
import './Wanted.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { getMyListings } from '../../api/listingsApi';
import { deleteWanted, getWanted, getWantedReplies, replyToWanted, reportWanted, setWantedStatus } from '../../api/sellerToolsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import { speciesTone } from '../../components/art/speciesArt';
import ReportDialog from '../../components/trust/ReportDialog';
import BackLink from '../../components/ui/BackLink';
import EmptyState from '../../components/ui/EmptyState';
import SectionHeading from '../../components/ui/SectionHeading';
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
        <EmptyState
          tone="error"
          title={error === 'notFound' ? t('sellerTools.wanted.notFound') : errorText(t, error)}
          actions={<Link to="/marketplace">{t('navigation.browseMarketplace')}</Link>}
        />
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

  const language = i18n.resolvedLanguage;
  const tone = speciesTone(ad.speciesName);
  const species = ad.speciesName ? getSpeciesLabel(t, ad.speciesName) : t('sellerTools.wanted.anySpecies');
  const place = getLocationLabel(t, getLocationKey(ad.location) || ad.location);
  const canReply = !ad.isMine && ad.status === 'open';
  const hasAside = ad.isMine || canReply || signedIn || Boolean(reportMessage);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <BackLink to="/wanted">{t('sellerTools.wanted.back')}</BackLink>
        <header className="wanted-head" data-tone={tone}>
          <SpeciesTile name={ad.speciesName} />
          <div>
            <p className="wanted-head-species">{species}</p>
            <h1>{ad.title}</h1>
            <p className="wanted-head-meta">
              <span>@{ad.buyer}</span>
              <span>{place}</span>
              <span>{formatDate(new Date(ad.createdAt), language)}</span>
              {ad.status === 'closed' && <span className="tool-badge">{t('sellerTools.wanted.closed')}</span>}
            </p>
          </div>
          <div className="wanted-head-budget">
            <p className="wanted-budget">
              {ad.budgetMax != null
                ? t('sellerTools.wanted.budget', { amount: formatMoney(ad.budgetMax, 'TWD', language) })
                : t('wantedBoard.openBudget')}
            </p>
          </div>
        </header>

        <div className={hasAside ? 'tool-split' : 'tool-stack'}>
          <div className="tool-stack">
            <article className="tool-card wanted-about">
              {ad.description && <p className="wanted-text">{ad.description}</p>}
              <dl className="tool-facts">
                <div><dt>{t('sellerTools.wanted.speciesLabel')}</dt><dd>{species}</dd></div>
                <div><dt>{t('sellerTools.wanted.locationLabel')}</dt><dd>{place}</dd></div>
              </dl>
            </article>

            {ad.isMine && (
              <section aria-labelledby="wanted-replies">
                <SectionHeading id="wanted-replies" title={t('sellerTools.wanted.repliesTitle')} count={replies?.length} />
                {replies === null && <p role="status">{t('sellerTools.loading')}</p>}
                {replies?.length === 0 && (
                  <EmptyState scene="wanted" color="amber" title={t('sellerTools.wanted.noReplies')} actions={<Link to="/marketplace">{t('navigation.browseMarketplace')}</Link>} />
                )}
                <ul className="wanted-replies">
                  {replies?.map((reply) => (
                    <li key={reply.id} className="tool-card">
                      <div className="wanted-reply-head">
                        <Link to={`/sellers/${reply.seller_id}`}>@{reply.seller}</Link>
                        <span className="tool-meta">{formatDate(new Date(reply.created_at), language)}</span>
                      </div>
                      <p className="wanted-text">{reply.message}</p>
                      {reply.listing && (
                        <Link className="wanted-reply-listing" data-tone={tone} to={reply.listing.path}>{t('sellerTools.wanted.seeListing', { title: reply.listing.title })}</Link>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {hasAside && (
            <aside className="tool-stack">
              {ad.isMine && (
                <div className="tool-card">
                  <div className="tool-actions wanted-wide">
                    <button type="button" onClick={toggleStatus} disabled={busy}>
                      {ad.status === 'open' ? t('sellerTools.wanted.close') : t('sellerTools.wanted.reopen')}
                    </button>
                    <button type="button" onClick={remove} disabled={busy}>{t('sellerTools.wanted.delete')}</button>
                  </div>
                  {actionError && <p className="tool-error" role="alert">{actionError}</p>}
                </div>
              )}

              {canReply && (
                ad.replied ? <p className="tool-card tool-success" role="status">{t('sellerTools.wanted.youReplied')}</p>
                  : signedIn ? <ReplyForm adId={ad.id} onSent={() => setAd({ ...ad, replied: true })} />
                    : (
                      <div className="tool-card">
                        <h2>{t('sellerTools.wanted.replyTitle')}</h2>
                        <p className="tool-page-lead">{t('sellerTools.wanted.replyPrivacy')}</p>
                        <div className="tool-actions wanted-wide">
                          <Link className="tool-primary" to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('sellerTools.wanted.signInToReply')}</Link>
                        </div>
                      </div>
                    )
              )}

              {!ad.isMine && signedIn && (
                <div className="tool-actions">
                  <button type="button" onClick={() => setReporting(true)}>{t('siteExtras.wantedReport.button')}</button>
                </div>
              )}
              {reportMessage && <p className="tool-success" role="status">{reportMessage}</p>}
            </aside>
          )}
        </div>
        {reporting && (
          <ReportDialog title={t('siteExtras.wantedReport.title', { title: ad.title })} onSubmit={submitReport} onClose={() => setReporting(false)} />
        )}
      </div>
    </div>
  );
}
