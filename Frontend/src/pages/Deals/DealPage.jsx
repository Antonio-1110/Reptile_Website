import '../Tools/ToolPage.css';
import './Deals.css';
import './DealPage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  cancelDeal, confirmHandover, confirmMeetup, extendDeal, getBuyerReviews, getDeal, getDealMessages, proposeMeetup,
  saveBuyerReview, saveCareNotes, sendDealMessage, setGuarantee,
} from '../../api/dealsApi';
import { saveSellerReview } from '../../api/listingsApi';
import { getExpos } from '../../api/sellerToolsApi';
import BackLink from '../../components/ui/BackLink';
import EmptyState from '../../components/ui/EmptyState';
import { formatDateTime, formatMoney } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import ContactLines from '../ListingDetail/components/ContactLines';
import BuyerRecord from './BuyerRecord';
import ListingMedia from './ListingMedia';
import { STATUS_TONES } from './statusTones';
import SafetyTips from '../../components/trust/SafetyTips';

const CANCEL_REASONS = ['no_show', 'changed_mind', 'problem', 'other'];

// A local "YYYY-MM-DDTHH:mm" for <input type="datetime-local">.
function toLocalInput(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// One deal, private to its buyer and seller: the reservation, where and when to meet, the hand-over
// checklist both tick, then the seller's care notes and the new owner's updates. Each side sees the
// other's contact details here (and nowhere else) while the deal is reserved or done.
export default function DealPage({ dealId }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [deal, setDeal] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [busy, setBusy] = useState('');
  const [errors, setErrors] = useState({});

  const load = useCallback(() => {
    setLoadError(null);
    getDeal(dealId).then(setDeal).catch((error) => setLoadError(error.status === 404 ? { key: 'deals.deal.notFound' } : toErrorState(error, 'deals.loadError')));
  }, [dealId]);

  useEffect(() => { load(); }, [load]);

  // Runs one change; its error shows next to the section it came from.
  const run = async (section, action) => {
    setErrors((current) => ({ ...current, [section]: '' }));
    setBusy(section);
    try {
      const result = await action();
      if (result && result.id === deal.id && result.status) setDeal(result);
      return true;
    } catch (error) {
      setErrors((current) => ({ ...current, [section]: error.message || t('deals.deal.error') }));
      return false;
    } finally {
      setBusy('');
    }
  };

  if (loadError) {
    return (
      <div className="tool-page">
        <div className="tool-page-inner">
          <EmptyState tone="error" title={errorText(t, loadError)} actions={<Link to="/offers?tab=deals">{t('deals.deal.back')}</Link>} />
        </div>
      </div>
    );
  }
  if (!deal) return <div className="tool-page"><div className="tool-page-inner"><p role="status" className="tool-page-lead">{t('deals.loading')}</p></div></div>;

  const money = (value) => formatMoney(value, 'TWD', language);
  const date = (value) => formatDateTime(new Date(value), language);
  const isSeller = deal.my_side === 'seller';
  const open = deal.status === 'reserved';
  const over = deal.status === 'cancelled' || deal.status === 'expired';
  const other = deal.counterpart;
  const sectionError = (section) => errors[section] && <p role="alert" className="deals-error">{errors[section]}</p>;

  return (
    <div className="tool-page deal-page">
      <div className="tool-page-inner">
        <BackLink to="/offers?tab=deals">{t('deals.deal.back')}</BackLink>

        <header className="deal-head" data-tone={STATUS_TONES[deal.status] ?? 'clay'}>
          <ListingMedia image={deal.listing.thumbnail} title={deal.listing.title} />
          <div className="deal-head-text">
            <div className="record-badges">
              <span className="tool-badge record-flag">{t(`deals.deal.status.${deal.status}`)}</span>
            </div>
            <h1>{deal.listing.path ? <Link to={deal.listing.path}>{deal.listing.title}</Link> : deal.listing.title}</h1>
            <p>{isSeller ? t('deals.deal.soldTo', { name: other.username }) : t('deals.deal.boughtFrom', { name: other.username })}</p>
            {deal.price != null && <p className="deal-head-price">{money(deal.price)}</p>}
            {deal.swap_description && <p>{t('deals.offers.swapFor', { what: deal.swap_description })}</p>}
            {open && (
              <p className="deal-head-reserved">
                {t('deals.deal.reservedUntil', { date: date(deal.reserved_until) })}
                {isSeller && !deal.extended && (
                  <> <button type="button" className="deals-link-button" disabled={busy === 'extend'} onClick={() => run('extend', () => extendDeal(deal.id))}>{t('deals.deal.extend')}</button></>
                )}
              </p>
            )}
            {deal.status === 'cancelled' && <p>{t('deals.deal.cancelledBecause', { reason: t(`deals.deal.cancelReasons.${deal.cancel_reason}`) })}{deal.cancel_note && <> “{deal.cancel_note}”</>}</p>}
            {deal.status === 'expired' && <p>{t('deals.deal.expiredNote')}</p>}
            {sectionError('extend')}
          </div>
        </header>

        <div className="tool-split">
          <div className="tool-stack">
            {!over && <Progress deal={deal} />}
            <Meetup deal={deal} open={open} busy={busy} run={run} sectionError={sectionError} date={date} />
            <Handover deal={deal} open={open} busy={busy} run={run} sectionError={sectionError} date={date} />
            {!over && <Messages deal={deal} />}
            {deal.can_review && <ReviewOther deal={deal} />}
          </div>

          <aside className="tool-stack">
            <section className="tool-card deals-contact">
              <h2>{t('deals.deal.contactTitle', { name: other.username })}</h2>
              {other.contact ? (
                <>
                  <ContactLines contact={other.contact} />
                  <p className="deals-muted">{t('deals.deal.contactPrivate')}</p>
                </>
              ) : <p className="deals-muted">{t('deals.deal.contactGone')}</p>}
              {isSeller && <BuyerRecord record={other.buyer_record} />}
            </section>

            <section className="tool-card">
              <h2>{t('deals.guarantee.title')}</h2>
              {deal.health_guarantee_days > 0 ? (
                <p>
                  {deal.guarantee_until
                    ? t('deals.guarantee.until', { count: deal.health_guarantee_days, date: date(deal.guarantee_until) })
                    : t('deals.guarantee.days', { count: deal.health_guarantee_days })}
                  {deal.guarantee_terms && <> “{deal.guarantee_terms}”</>}
                </p>
              ) : <p className="deals-muted">{t('deals.guarantee.none')}</p>}
              {isSeller && open && !deal.buyer_confirmed_at && <GuaranteeForm deal={deal} busy={busy} run={run} />}
              {sectionError('guarantee')}
            </section>

            {!over && <CareNotes deal={deal} isSeller={isSeller} busy={busy} run={run} sectionError={sectionError} />}

            {open && <CancelDeal deal={deal} busy={busy} run={run} sectionError={sectionError} />}
          </aside>
        </div>
      </div>
    </div>
  );
}

// Where the deal stands: reserved, meet-up agreed, handed over.
function Progress({ deal }) {
  const { t } = useTranslation();
  const done = deal.status === 'completed';
  const steps = [
    { label: t('deals.deal.status.reserved'), reached: true },
    { label: t('dealsView.meetupAgreed'), reached: done || Boolean(deal.meetup_confirmed_at) },
    { label: t('deals.deal.status.completed'), reached: done },
  ];
  const next = steps.findIndex((step) => !step.reached);
  return (
    <ol className="deal-progress">
      {steps.map((step, index) => (
        <li key={step.label} className={step.reached ? 'is-reached' : ''} aria-current={index === next ? 'step' : undefined}>{step.label}</li>
      ))}
    </ol>
  );
}

function Meetup({ deal, open, busy, run, sectionError, date }) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [expos, setExpos] = useState([]);
  const [place, setPlace] = useState(deal.meetup_place || '');
  const [at, setAt] = useState(deal.meetup_at ? toLocalInput(new Date(deal.meetup_at)) : '');
  const [expo, setExpo] = useState(deal.meetup_expo ? String(deal.meetup_expo.id) : '');
  const expoName = (item) => (i18n.resolvedLanguage === 'zh' ? item.name_zh || item.name_en : item.name_en);

  useEffect(() => {
    if (editing) getExpos().then(setExpos).catch(() => setExpos([]));
  }, [editing]);

  const submit = async (event) => {
    event.preventDefault();
    const ok = await run('meetup', () => proposeMeetup(deal.id, { place, at: new Date(at).toISOString(), expo: expo ? Number(expo) : null }));
    if (ok) setEditing(false);
  };

  return (
    <section className="tool-card">
      <h2>{t('deals.meetup.title')}</h2>
      {deal.meetup_at ? (
        <div className="deals-meetup">
          <p className="deals-meetup-when">{date(deal.meetup_at)}</p>
          {deal.meetup_expo && <p>{t('deals.meetup.atExpo', { name: expoName(deal.meetup_expo) })}{deal.meetup_expo.venue && <> · {deal.meetup_expo.venue}</>}</p>}
          {deal.meetup_place && <p>{deal.meetup_place}</p>}
          <p className="deals-muted">
            {deal.meetup_confirmed_at ? t('deals.meetup.confirmed')
              : deal.meetup_proposed_by_me ? t('deals.meetup.waitingOther') : t('deals.meetup.waitingYou')}
          </p>
        </div>
      ) : <p className="deals-muted">{t('deals.meetup.none')}</p>}
      {open && (
        <div className="tool-actions">
          {deal.meetup_at && !deal.meetup_confirmed_at && !deal.meetup_proposed_by_me && (
            <button type="button" className="tool-primary" disabled={busy === 'meetup'} onClick={() => run('meetup', () => confirmMeetup(deal.id))}>{t('deals.meetup.confirm')}</button>
          )}
          {!editing && (
            <button type="button" onClick={() => setEditing(true)}>
              {deal.meetup_at ? t('deals.meetup.change') : t('deals.meetup.suggest')}
            </button>
          )}
        </div>
      )}
      {open && editing && (
        <form className="tool-form deals-form" onSubmit={submit}>
          <label>
            <span>{t('deals.meetup.when')}</span>
            <input type="datetime-local" value={at} onChange={(event) => setAt(event.target.value)} required />
          </label>
          {expos.length > 0 && (
            <label>
              <span>{t('deals.meetup.expo')}</span>
              <select value={expo} onChange={(event) => setExpo(event.target.value)}>
                <option value="">{t('deals.meetup.noExpo')}</option>
                {expos.map((item) => <option key={item.id} value={item.id}>{expoName(item)} ({item.starts_on})</option>)}
              </select>
            </label>
          )}
          <label>
            <span>{t('deals.meetup.where')}</span>
            <input type="text" maxLength={200} value={place} onChange={(event) => setPlace(event.target.value)} placeholder={t('deals.meetup.wherePlaceholder')} required={!expo} />
            <small>{t('deals.meetup.privateHint')}</small>
          </label>
          <div className="deals-actions">
            <button type="submit" className="tool-primary deals-self-start" disabled={busy === 'meetup'}>{t('deals.meetup.send')}</button>
            <button type="button" className="deals-self-start" onClick={() => setEditing(false)}>{t('deals.cancel')}</button>
          </div>
        </form>
      )}
      {sectionError('meetup')}
      {open && <SafetyTips />}
    </section>
  );
}

function GuaranteeForm({ deal, busy, run }) {
  const { t } = useTranslation();
  const [days, setDays] = useState(String(deal.health_guarantee_days || 0));
  const [terms, setTerms] = useState(deal.guarantee_terms || '');
  return (
    <form className="tool-form deals-form" onSubmit={(event) => { event.preventDefault(); run('guarantee', () => setGuarantee(deal.id, days, terms)); }}>
      <label>
        <span>{t('deals.guarantee.daysLabel')}</span>
        <input type="number" min="0" max="30" value={days} onChange={(event) => setDays(event.target.value)} />
      </label>
      <label>
        <span>{t('deals.guarantee.termsLabel')}</span>
        <input type="text" maxLength={500} value={terms} onChange={(event) => setTerms(event.target.value)} placeholder={t('deals.guarantee.termsPlaceholder')} />
      </label>
      <button type="submit" className="deals-self-start" disabled={busy === 'guarantee'}>{t('deals.guarantee.save')}</button>
    </form>
  );
}

function Handover({ deal, open, busy, run, sectionError, date }) {
  const { t } = useTranslation();
  const side = deal.my_side;
  const mine = deal[`${side}_confirmed_at`];
  const [checks, setChecks] = useState(deal[`${side}_checks`] || []);
  const [note, setNote] = useState(deal[`${side}_note`] || '');
  const toggle = (key) => setChecks((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  const label = (key) => deal.checklist.find((item) => item.key === key)?.label || key;

  return (
    <section className="tool-card">
      <h2>{t('deals.handover.title')}</h2>
      <p className="deals-muted">{t('deals.handover.intro')}</p>
      {open && !mine ? (
        <form className="tool-form deals-form" onSubmit={(event) => { event.preventDefault(); run('handover', () => confirmHandover(deal.id, checks, note)); }}>
          <fieldset className="deals-checklist">
            <legend className="sr-only">{t('deals.handover.title')}</legend>
            {deal.checklist.map((item) => (
              <label key={item.key} className="deals-check">
                <input type="checkbox" checked={checks.includes(item.key)} onChange={() => toggle(item.key)} />
                <span>{item.label}</span>
              </label>
            ))}
          </fieldset>
          <label>
            <span>{t('deals.handover.noteLabel')}</span>
            <textarea rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder={t('deals.handover.notePlaceholder')} />
          </label>
          <button type="submit" className="tool-primary deals-self-start" disabled={busy === 'handover'}>
            {side === 'buyer' ? t('deals.handover.confirmBuyer') : t('deals.handover.confirmSeller')}
          </button>
        </form>
      ) : null}
      <div className="deals-handover-sides">
        {['seller', 'buyer'].map((who) => (
          <div key={who}>
            <h3>{t(`deals.handover.${who}`)}</h3>
            {deal[`${who}_confirmed_at`] ? (
              <>
                <p className="deals-muted">{t('deals.handover.confirmedAt', { date: date(deal[`${who}_confirmed_at`]) })}</p>
                <ul className="deals-ticks">
                  {deal.checklist.map((item) => (
                    <li key={item.key} className={deal[`${who}_checks`].includes(item.key) ? 'is-ticked' : 'is-unticked'}>
                      <span aria-hidden="true">{deal[`${who}_checks`].includes(item.key) ? '✓' : '–'}</span>{' '}
                      {label(item.key)}
                      <span className="sr-only">{deal[`${who}_checks`].includes(item.key) ? t('deals.handover.ticked') : t('deals.handover.notTicked')}</span>
                    </li>
                  ))}
                </ul>
                {deal[`${who}_note`] && <p>“{deal[`${who}_note`]}”</p>}
              </>
            ) : <p className="deals-muted">{t('deals.handover.notYet')}</p>}
          </div>
        ))}
      </div>
      {sectionError('handover')}
    </section>
  );
}

function CareNotes({ deal, isSeller, busy, run, sectionError }) {
  const { t } = useTranslation();
  const [text, setText] = useState(deal.care_notes || '');
  const [saved, setSaved] = useState(false);
  return (
    <section className="tool-card">
      <h2>{t('deals.care.title')}</h2>
      {isSeller ? (
        <form className="tool-form deals-form" onSubmit={async (event) => {
          event.preventDefault();
          setSaved(await run('care', () => saveCareNotes(deal.id, text)));
        }}>
          <p className="deals-muted">{t('deals.care.sellerIntro')}</p>
          <label className="sr-only" htmlFor="deal-care-notes">{t('deals.care.title')}</label>
          <textarea id="deal-care-notes" rows={5} maxLength={3000} value={text} onChange={(event) => { setText(event.target.value); setSaved(false); }} />
          <button type="submit" className="deals-self-start" disabled={busy === 'care'}>{t('deals.care.save')}</button>
          {saved && <p role="status" className="deals-muted">{t('deals.care.saved')}</p>}
        </form>
      ) : (
        deal.care_notes ? <p className="deals-prewrap">{deal.care_notes}</p> : <p className="deals-muted">{t('deals.care.none')}</p>
      )}
      {sectionError('care')}
    </section>
  );
}

function Messages({ deal }) {
  const { t, i18n } = useTranslation();
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const after = deal.status === 'completed';

  useEffect(() => {
    let active = true;
    getDealMessages(deal.id).then((items) => active && setMessages(items)).catch(() => active && setMessages([]));
    return () => { active = false; };
  }, [deal.id]);

  const send = async (event) => {
    event.preventDefault();
    setError('');
    setSending(true);
    try {
      const message = await sendDealMessage(deal.id, text);
      setMessages((items) => [...(items || []), message]);
      setText('');
    } catch (requestError) {
      setError(requestError.message || t('deals.messages.error'));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="tool-card">
      <h2>{after ? t('deals.messages.afterTitle') : t('deals.messages.title')}</h2>
      <p className="deals-muted">{after ? (deal.my_side === 'buyer' ? t('deals.messages.afterBuyer') : t('deals.messages.afterSeller')) : t('deals.messages.intro')}</p>
      {messages === null ? <p className="deals-muted">{t('deals.loading')}</p> : (
        <ul className="deals-messages">
          {messages.map((message) => (
            <li key={message.id} className={message.is_mine ? 'is-mine' : ''}>
              <span className="deals-muted">{message.author} · {formatDateTime(new Date(message.created_at), i18n.resolvedLanguage)}</span>
              <p className="deals-prewrap">{message.text}</p>
            </li>
          ))}
        </ul>
      )}
      <form className="tool-form deals-form" onSubmit={send}>
        <label className="sr-only" htmlFor="deal-message">{t('deals.messages.label')}</label>
        <textarea id="deal-message" rows={2} maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} placeholder={after && deal.my_side === 'buyer' ? t('deals.messages.updatePlaceholder') : t('deals.messages.placeholder')} />
        <button type="submit" className="tool-primary deals-self-start" disabled={sending || !text.trim()}>{sending ? t('auctions.pleaseWait') : t('deals.messages.send')}</button>
      </form>
      {error && <p role="alert" className="deals-error">{error}</p>}
    </section>
  );
}

// Sellers rate the buyer (no-shows included); buyers rate the seller once it's handed over.
function ReviewOther({ deal }) {
  const { t } = useTranslation();
  const isSeller = deal.my_side === 'seller';
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [noShow, setNoShow] = useState(deal.cancel_reason === 'no_show');
  const [state, setState] = useState({ busy: false, error: '', done: false });

  useEffect(() => {
    if (!isSeller) return;
    getBuyerReviews(deal.counterpart.id).then((data) => {
      if (data.my_review) {
        setRating(data.my_review.rating);
        setComment(data.my_review.comment);
        setNoShow(data.my_review.no_show);
      }
    }).catch(() => {});
  }, [isSeller, deal.counterpart.id]);

  const submit = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: '', done: false });
    try {
      if (isSeller) await saveBuyerReview(deal.counterpart.id, { rating, comment, noShow });
      else await saveSellerReview(deal.counterpart.id, rating, comment);
      setState({ busy: false, error: '', done: true });
    } catch (error) {
      setState({ busy: false, error: error.message || t('deals.review.error'), done: false });
    }
  };

  return (
    <section className="tool-card">
      <h2>{isSeller ? t('deals.review.buyerTitle', { name: deal.counterpart.username }) : t('deals.review.sellerTitle', { name: deal.counterpart.username })}</h2>
      <form className="tool-form deals-form" onSubmit={submit}>
        <fieldset className="deals-stars">
          <legend>{t('deals.review.rating')}</legend>
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value}>
              <input type="radio" name="deal-rating" value={value} checked={rating === value} onChange={() => setRating(value)} />
              <span>{t('deals.review.stars', { count: value })}</span>
            </label>
          ))}
        </fieldset>
        {isSeller && (
          <label className="deals-check">
            <input type="checkbox" checked={noShow} onChange={(event) => setNoShow(event.target.checked)} />
            <span>{t('deals.review.noShow')}</span>
          </label>
        )}
        <label>
          <span>{t('deals.review.comment')}</span>
          <textarea rows={2} maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} />
          <small>{t('deals.review.publicHint')}</small>
        </label>
        <button type="submit" className="tool-primary deals-self-start" disabled={state.busy}>{t('deals.review.save')}</button>
        {state.done && <p role="status" className="deals-muted">{t('deals.review.saved')}</p>}
        {state.error && <p role="alert" className="deals-error">{state.error}</p>}
      </form>
    </section>
  );
}

function CancelDeal({ deal, busy, run, sectionError }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  return (
    <section className={open ? 'tool-card' : undefined}>
      {!open ? (
        <button type="button" className="deals-self-start is-danger" onClick={() => setOpen(true)}>{t('deals.deal.cancel')}</button>
      ) : (
        <form className="tool-form deals-form" onSubmit={(event) => { event.preventDefault(); run('cancel', () => cancelDeal(deal.id, reason, note)); }}>
          <h2>{t('deals.deal.cancelTitle')}</h2>
          <p className="deals-muted">{t('deals.deal.cancelIntro')}</p>
          <label>
            <span>{t('deals.deal.cancelReason')}</span>
            <select value={reason} onChange={(event) => setReason(event.target.value)} required>
              <option value="">{t('deals.deal.pickReason')}</option>
              {CANCEL_REASONS.map((key) => <option key={key} value={key}>{t(`deals.deal.cancelReasons.${key}`)}</option>)}
            </select>
          </label>
          <label>
            <span>{t('deals.deal.cancelNote')}</span>
            <input type="text" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className="deals-actions">
            <button type="submit" className="deals-self-start is-danger" disabled={busy === 'cancel'}>{t('deals.deal.cancelConfirm')}</button>
            <button type="button" className="deals-self-start" onClick={() => setOpen(false)}>{t('deals.deal.keep')}</button>
          </div>
        </form>
      )}
      {sectionError('cancel')}
    </section>
  );
}
