import '../Tools/ToolPage.css';
import '../Deals/Deals.css';
import './InquiriesPage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { getInquiriesPage, isLoggedIn, markInquiryReplied } from '../../api/listingsApi';
import { INQUIRIES_CHANGED } from '../../components/layout/AccountMenu';
import { formatDateTime } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import ContactLines from '../ListingDetail/components/ContactLines';
import ReserveForBuyer from '../Deals/ReserveForBuyer';
import ListingMedia from '../Deals/ListingMedia';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SavedReplyCopy from '../../components/sellerTools/SavedReplyCopy';
import { getSavedReplies } from '../../api/sellerToolsApi';

const TABS = ['seller', 'buyer'];

// Contact requests from both sides. Sellers see the buyer's details and mark the inquiry replied once
// they've been in touch (which emails the buyer); buyers see who they asked and whether the seller
// says they've answered. The seller's own details never appear here.
export default function InquiriesPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  // Emails link to ?role=seller or ?role=buyer.
  const [searchParams, setSearchParams] = useSearchParams();
  const role = searchParams.get('role') === 'buyer' ? 'buyer' : 'seller';
  const [feed, setFeed] = useState({ inquiries: null, nextPage: 1, loading: true, error: null });
  const [updating, setUpdating] = useState(null);
  const [rowMessage, setRowMessage] = useState({});
  // The seller's saved replies, to copy into a LINE chat with the buyer (null until loaded, or if they can't be).
  const [savedReplies, setSavedReplies] = useState(null);

  useEffect(() => {
    if (!isLoggedIn() || role !== 'seller' || savedReplies) return;
    getSavedReplies().then(setSavedReplies).catch(() => setSavedReplies(null));
  }, [role, savedReplies]);

  const load = useCallback((page, currentRole) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getInquiriesPage({ role: currentRole, page })
      .then(({ results, hasMore }) => setFeed((current) => ({
        inquiries: page === 1 ? results : [...(current.inquiries || []), ...results],
        nextPage: hasMore ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'inquiries.loadError') })));
  }, []);

  useEffect(() => {
    if (!isLoggedIn()) return;
    setFeed({ inquiries: null, nextPage: 1, loading: true, error: null });
    load(1, role);
  }, [load, role]);

  const markReplied = async (inquiry) => {
    setUpdating(inquiry.id);
    setRowMessage((current) => ({ ...current, [inquiry.id]: null }));
    try {
      const updated = await markInquiryReplied(inquiry.id);
      setFeed((current) => ({
        ...current,
        inquiries: current.inquiries.map((item) => (item.id === updated.id ? updated : item)),
      }));
      setRowMessage((current) => ({ ...current, [inquiry.id]: { ok: true } }));
      window.dispatchEvent(new Event(INQUIRIES_CHANGED));
    } catch {
      setRowMessage((current) => ({ ...current, [inquiry.id]: { ok: false } }));
    } finally {
      setUpdating(null);
    }
  };

  if (!isLoggedIn()) {
    return (
      <div className="tool-page">
        <div className="tool-page-inner">
          <PageHero
            title={t('inquiries.signedOutTitle')}
            scene="alerts"
            tone="teal"
            actions={<Link to={`/signin?next=${encodeURIComponent(`/inquiries?role=${role}`)}`}>{t('auth.signIn')}</Link>}
          />
        </div>
      </div>
    );
  }

  const { inquiries } = feed;
  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('inquiries.title')}
          lead={t('inquiries.subtitle')}
          scene="alerts"
          tone="teal"
          actions={(
            <>
              <Link to="/marketplace">{t('inquiries.browse')}</Link>
              <Link to="/seller-tools">{t('sellerToolsPage.title')}</Link>
            </>
          )}
        />

        <div className="deals-tabs" role="tablist" aria-label={t('inquiries.tabsLabel')}>
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={role === tab}
              className={`deals-tab${role === tab ? ' is-selected' : ''}`}
              onClick={() => setSearchParams({ role: tab }, { replace: true })}
            >
              {t(`inquiries.tabs.${tab}`)}
            </button>
          ))}
        </div>

        {feed.error && (
          <EmptyState
            tone="error"
            title={errorText(t, feed.error)}
            actions={<button type="button" onClick={() => load(inquiries ? feed.nextPage || 1 : 1, role)}>{t('listings.retry')}</button>}
          />
        )}
        {inquiries === null && feed.loading && <p className="tool-page-lead">{t('inquiries.loading')}</p>}
        {inquiries && inquiries.length === 0 && !feed.loading && (
          <EmptyState
            art="chameleon"
            color="teal"
            title={t(`inquiries.tabs.${role}`)}
            actions={role === 'buyer'
              ? <Link to="/marketplace">{t('inquiries.browse')}</Link>
              : <Link to="/my-listings">{t('salesRecord.myListings')}</Link>}
          >
            {t(`inquiries.empty.${role}`)}
          </EmptyState>
        )}

        {inquiries && inquiries.length > 0 && (
          <ul className={`record-list${feed.loading ? ' is-refreshing' : ''}`}>
            {inquiries.map((inquiry) => {
              const date = (value) => formatDateTime(value, language);
              const waiting = !inquiry.repliedAt;
              const message = rowMessage[inquiry.id];
              const needsReply = waiting && role === 'seller';
              return (
                <li key={inquiry.id} className={`tool-card inquiries-row${needsReply ? ' needs-action' : ''}`} data-tone={needsReply ? 'amber' : undefined}>
                  <div className="record-head">
                    <ListingMedia image={inquiry.listing.image} title={inquiry.listing.title} />
                    <div className="record-head-text">
                      {needsReply && <div className="record-badges"><span className="tool-badge record-flag">{t('myOrders.actionNeeded')}</span></div>}
                      <h2><Link to={inquiry.listingPath}>{inquiry.listing.title}</Link></h2>
                      <span className="deals-muted">{t('inquiries.sentAt', { date: date(inquiry.createdAt) })}</span>
                    </div>
                  </div>

                  {role === 'seller' ? (
                    <>
                      {inquiry.message && (
                        <blockquote className="inquiries-message" aria-label={t('siteExtras.inquiryNote.fromBuyer')}>{inquiry.message}</blockquote>
                      )}
                      {inquiry.wantsVideo && <p className="inquiries-video">{t('listingVideo.sellerAsked')}</p>}
                      <div className="inquiries-contact">
                        <p className="deals-muted">{t('inquiries.receivedIntro')}</p>
                        <ContactLines contact={inquiry.buyer} />
                      </div>
                      <SavedReplyCopy replies={savedReplies} listingTitle={inquiry.listing.title} buyerName={inquiry.buyer?.name || inquiry.buyer?.username || ''} />
                      {waiting ? (
                        <div className="inquiries-reply">
                          <button type="button" className="tool-primary" disabled={updating === inquiry.id} onClick={() => markReplied(inquiry)}>
                            {updating === inquiry.id ? t('auctions.pleaseWait') : t('inquiries.markReplied')}
                          </button>
                          <span className="deals-muted">{t('inquiries.markRepliedHint')}</span>
                        </div>
                      ) : (
                        <p className="inquiries-state is-done">{t('inquiries.repliedSeller', { date: date(inquiry.repliedAt) })}</p>
                      )}
                      <ReserveForBuyer inquiry={inquiry} />
                    </>
                  ) : (
                    <>
                      <p>
                        <Link to={`/sellers/${inquiry.seller.id}`}>{t('inquiries.sentTo', { seller: inquiry.seller.displayName })}</Link>
                      </p>
                      {inquiry.wantsVideo && <p className="inquiries-video">{t('listingVideo.buyerAsked')}</p>}
                      {inquiry.message && (
                        <blockquote className="inquiries-message" aria-label={t('siteExtras.inquiryNote.yours')}>{inquiry.message}</blockquote>
                      )}
                      <p className={`inquiries-state${waiting ? '' : ' is-done'}`}>
                        {waiting ? t('inquiries.waitingBuyer') : t('inquiries.repliedBuyer', { date: date(inquiry.repliedAt) })}
                      </p>
                    </>
                  )}
                  {message?.ok && <p role="status" className="inquiries-state is-done">{t('inquiries.repliedToast')}</p>}
                  {message && !message.ok && <p role="alert" className="deals-error">{t('inquiries.markRepliedError')}</p>}
                </li>
              );
            })}
          </ul>
        )}

        {inquiries && feed.nextPage && !feed.error && (
          <div className="tool-actions">
            <button type="button" disabled={feed.loading} onClick={() => load(feed.nextPage, role)}>
              {feed.loading ? t('inquiries.loading') : t('inquiries.loadMore')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
