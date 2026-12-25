import '../Tools/ToolPage.css';
import './Hatches.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import {
  deleteHatchPlan, getHatchPlan, getWaitlist, joinWaitlist, leaveWaitlist, offerSpot, removeSpot, setHatchPlanStatus,
} from '../../api/hatchesApi';
import { getMyListings } from '../../api/listingsApi';
import BackLink from '../../components/ui/BackLink';
import { SpeciesTile } from '../../components/art/ReptileArt';
import { speciesTone } from '../../components/art/speciesArt';
import EmptyState from '../../components/ui/EmptyState';
import SectionHeading from '../../components/ui/SectionHeading';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import { formatDate } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import { HatchQueue, HatchStages } from './HatchPlanCard';
import { formatHatchMonth, priceText } from './hatchFormat';

const STAGES = ['planned', 'laid', 'hatched', 'closed'];

function OfferForm({ spot, listings, onSent, onCancel }) {
  const { t } = useTranslation();
  const [message, setMessage] = useState('');
  const [listingId, setListingId] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      onSent(await offerSpot(spot.id, { message: message.trim(), listingId }));
    } catch (caught) {
      setError(caught.message || t('hatches.manage.actionError'));
      setSending(false);
    }
  };

  return (
    <form className="tool-form" onSubmit={submit} noValidate>
      <h3>{t('hatches.manage.offerTitle', { buyer: spot.buyer })}</h3>
      <label>
        <span>{t('hatches.manage.offerMessage')}</span>
        <textarea rows={3} maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} />
      </label>
      {listings.length > 0 && (
        <label>
          <span>{t('hatches.manage.offerListing')}</span>
          <select value={listingId} onChange={(event) => setListingId(event.target.value)}>
            <option value="">{t('hatches.manage.noListing')}</option>
            {listings.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
      )}
      {error && <p className="tool-error" role="alert">{error}</p>}
      <div className="tool-actions">
        <button type="submit" disabled={sending}>{sending ? t('hatches.saving') : t('hatches.manage.sendOffer')}</button>
        <button type="button" onClick={onCancel} disabled={sending}>{t('hatches.manage.cancel')}</button>
      </div>
    </form>
  );
}

// The breeder's view of who is in line, with an offer or a removal for each buyer.
function Queue({ planId, tone }) {
  const { t, i18n } = useTranslation();
  const [spots, setSpots] = useState(null);
  const [error, setError] = useState('');
  const [offering, setOffering] = useState(null);
  const [listings, setListings] = useState([]);

  useEffect(() => {
    getWaitlist(planId).then(setSpots).catch((caught) => setError(caught.message || t('hatches.loadError')));
    // Hatchlings are live animals still for sale.
    getMyListings()
      .then((all) => setListings(all.filter((item) => item.category === 'live_animal' && !item.is_hidden && ['available', 'reserved'].includes(item.status || 'available'))))
      .catch(() => {});
  }, [planId, t]);

  const replace = (updated) => setSpots((current) => current.map((spot) => (spot.id === updated.id ? { ...spot, ...updated, position: spot.position } : spot)));

  const remove = async (spot) => {
    if (!window.confirm(t('hatches.manage.confirmRemove', { buyer: spot.buyer }))) return;
    setError('');
    try {
      await removeSpot(spot.id);
      // Everyone behind moves up a place.
      setSpots(await getWaitlist(planId));
    } catch (caught) {
      setError(caught.message || t('hatches.manage.actionError'));
    }
  };

  return (
    <section aria-labelledby="hatch-queue">
      <SectionHeading id="hatch-queue" title={t('hatches.manage.queueTitle')} />
      {error && <p className="tool-error" role="alert">{error}</p>}
      {spots === null && !error && <p role="status">{t('hatches.loading')}</p>}
      {spots?.length === 0 && <EmptyState art="snake" title={t('hatches.manage.queueEmpty')} />}
      {spots?.length > 0 && (
        <ul className="tool-card hatch-lineup">
          {spots.map((spot) => (
            <li key={spot.id}>
              <span className="hatch-lineup-position" data-tone={tone}>
                {spot.position ? t('hatches.manage.position', { position: spot.position }) : <span aria-hidden="true">–</span>}
              </span>
              <div className="hatch-lineup-body">
                <div className="hatch-queue-row">
                  <strong>@{spot.buyer}</strong>
                  <span className="tool-meta">{formatDate(new Date(spot.created_at), i18n.resolvedLanguage)}</span>
                  {spot.status === 'offered' && <span className="tool-badge" data-tone="moss">{t('hatches.manage.offeredBadge')}</span>}
                  {spot.status === 'removed' && <span className="tool-badge">{t('hatches.manage.removedBadge')}</span>}
                </div>
                {spot.note && <p className="hatch-text">{spot.note}</p>}
                {spot.listing && <p><Link to={spot.listing.path}>{t('hatches.join.seeListing', { title: spot.listing.title })}</Link></p>}
                {spot.status !== 'removed' && offering === spot.id && (
                  <OfferForm spot={spot} listings={listings} onCancel={() => setOffering(null)} onSent={(updated) => { replace(updated); setOffering(null); }} />
                )}
              </div>
              {spot.status !== 'removed' && offering !== spot.id && (
                <div className="tool-actions">
                  <button type="button" onClick={() => setOffering(spot.id)}>{t('hatches.manage.offer')}</button>
                  <button type="button" onClick={() => remove(spot)}>{t('hatches.manage.remove')}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function JoinBox({ plan, onChange }) {
  const { t } = useTranslation();
  const location = useLocation();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const spot = plan.mySpot;

  if (!isLoggedIn()) {
    return plan.status === 'closed' ? null : (
      <div className="hatch-join">
        <p className="tool-page-lead">{t('hatches.join.privacy')}</p>
        <div className="tool-actions hatch-wide">
          <Link className="tool-primary" to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('hatches.join.signIn')}</Link>
        </div>
      </div>
    );
  }
  if (spot?.status === 'removed') return <p className="tool-page-lead">{t('hatches.join.removed')}</p>;

  const join = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onChange(await joinWaitlist(plan.id, note.trim()));
    } catch (caught) {
      setError(caught.message || t('hatches.join.error'));
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!window.confirm(t('hatches.join.confirmLeave'))) return;
    setBusy(true);
    setError('');
    try {
      await leaveWaitlist(plan.id);
      onChange({ ...plan, mySpot: null, queueCount: Math.max(0, plan.queueCount - 1) });
    } catch (caught) {
      setError(caught.message || t('hatches.manage.actionError'));
    } finally {
      setBusy(false);
    }
  };

  if (spot) {
    return (
      <div className="hatch-join">
        <p className="hatch-spot" role="status">
          {spot.status === 'offered' ? t('hatches.join.offered') : t('hatches.yourPlace', { position: spot.position })}
        </p>
        {spot.offerMessage && <p className="hatch-text">{spot.offerMessage}</p>}
        {spot.listing && <p><Link to={spot.listing.path}>{t('hatches.join.seeListing', { title: spot.listing.title })}</Link></p>}
        {spot.note && <p className="tool-page-lead">{spot.note}</p>}
        {error && <p className="tool-error" role="alert">{error}</p>}
        <div className="tool-actions"><button type="button" onClick={leave} disabled={busy}>{t('hatches.join.leave')}</button></div>
      </div>
    );
  }
  if (plan.status === 'closed') return <p className="tool-page-lead">{t('hatches.join.closed')}</p>;
  if (plan.maxSpots && plan.queueCount >= plan.maxSpots) return <p className="tool-page-lead">{t('hatches.join.full')}</p>;

  return (
    <form className="tool-form hatch-wide" onSubmit={join} noValidate>
      <h2>{t('hatches.join.title')}</h2>
      <label>
        <span>{t('hatches.join.noteLabel')}</span>
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder={t('hatches.join.notePlaceholder')} />
      </label>
      <p className="tool-page-lead">{t('hatches.join.privacy')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      <div className="tool-actions">
        <button type="submit" disabled={busy}>{busy ? t('hatches.saving') : t('hatches.join.submit')}</button>
      </div>
    </form>
  );
}

export default function HatchPlanDetailPage({ planId }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let active = true;
    getHatchPlan(planId)
      .then((loaded) => active && setPlan(loaded))
      .catch((caught) => active && setError(caught.status === 404 ? 'notFound' : toErrorState(caught, 'hatches.loadError')));
    return () => { active = false; };
  }, [planId]);

  if (error) {
    return (
      <div className="tool-page"><div className="tool-page-inner">
        <BackLink to="/hatches">{t('hatches.back')}</BackLink>
        <EmptyState
          tone="error"
          title={error === 'notFound' ? t('hatches.notFound') : errorText(t, error)}
          actions={<Link to="/hatches">{t('hatches.title')}</Link>}
        />
      </div></div>
    );
  }
  if (!plan) return <div className="tool-page"><div className="tool-page-inner"><p role="status">{t('hatches.loading')}</p></div></div>;

  const changeStage = async (event) => {
    setBusy(true);
    setActionError('');
    try {
      setPlan(await setHatchPlanStatus(plan.id, event.target.value));
    } catch (caught) {
      setActionError(caught.message || t('hatches.manage.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(t('hatches.manage.confirmDelete'))) return;
    setBusy(true);
    try {
      await deleteHatchPlan(plan.id);
      navigate('/hatches');
    } catch (caught) {
      setActionError(caught.message || t('hatches.manage.actionError'));
      setBusy(false);
    }
  };

  const language = i18n.resolvedLanguage;
  const tone = speciesTone(plan.speciesName);
  const price = priceText(t, plan, language);
  const location = getLocationLabel(t, getLocationKey(plan.location) || plan.location);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <BackLink to="/hatches">{t('hatches.back')}</BackLink>
        <header className="hatch-head" data-tone={tone}>
          <div className="hatch-head-title">
            <SpeciesTile name={plan.speciesName} />
            <div>
              {plan.speciesName && <p className="hatch-head-species">{getSpeciesLabel(t, plan.speciesName)}</p>}
              <h1>{plan.title}</h1>
              <p className="hatch-head-meta">
                <Link to={`/sellers/${plan.breederId}`}>@{plan.breeder}</Link>
                <span>{formatDate(new Date(plan.createdAt), language)}</span>
              </p>
            </div>
          </div>
          <dl className="hatch-parents">
            <div><dt>{t('hatches.female')} <span aria-hidden="true">♀</span></dt><dd>{plan.female}</dd></div>
            <span className="hatch-parents-cross" aria-hidden="true">×</span>
            <div><dt>{t('hatches.male')} <span aria-hidden="true">♂</span></dt><dd>{plan.male}</dd></div>
          </dl>
        </header>

        <div className="tool-split">
          <div className="tool-stack">
            <article className="tool-card hatch-about">
              <HatchStages status={plan.status} />
              <dl className="tool-facts">
                {plan.expectedHatch && <div><dt>{t('hatches.form.expectedLabel')}</dt><dd>{formatHatchMonth(plan.expectedHatch, language)}</dd></div>}
                <div><dt>{t('hatches.form.locationLabel')}</dt><dd>{location}</dd></div>
                {plan.speciesName && <div><dt>{t('hatches.form.speciesLabel')}</dt><dd>{getSpeciesLabel(t, plan.speciesName)}</dd></div>}
                {plan.maxSpots > 0 && <div><dt>{t('hatches.form.maxSpotsLabel')}</dt><dd>{plan.maxSpots}</dd></div>}
              </dl>
              {plan.description && <p className="hatch-text hatch-description">{plan.description}</p>}
            </article>
            {plan.isMine && <Queue planId={plan.id} tone={tone} />}
          </div>

          <aside className="tool-card hatch-aside">
            {price && <p className="hatch-price">{price}</p>}
            <HatchQueue plan={plan} />
            {plan.isMine ? (
              <div className="hatch-join">
                <div className="tool-form">
                  <label>
                    <span>{t('hatches.manage.statusLabel')}</span>
                    <select value={plan.status} onChange={changeStage} disabled={busy} aria-describedby="hatch-stage-hint">
                      {STAGES.map((stage) => <option key={stage} value={stage}>{t(`hatches.status.${stage}`)}</option>)}
                    </select>
                    <small id="hatch-stage-hint">{t('hatches.manage.statusHint')}</small>
                  </label>
                </div>
                <div className="tool-actions">
                  <button type="button" onClick={remove} disabled={busy}>{t('hatches.manage.delete')}</button>
                </div>
                {actionError && <p className="tool-error" role="alert">{actionError}</p>}
              </div>
            ) : (
              <JoinBox plan={plan} onChange={setPlan} />
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
