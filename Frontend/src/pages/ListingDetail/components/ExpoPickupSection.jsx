import './KeeperPanels.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { addExpoPickup, removeExpoPickup } from '../../../api/keeperToolsApi';
import { getExpos } from '../../../api/sellerToolsApi';
import { expoDates, expoName } from '../../../utils/expoName';

const upcoming = (expo) => (expo.ends_on || expo.starts_on) >= new Date().toISOString().slice(0, 10);

// Expo pickup on a listing. Buyers see which expos the seller is bringing it to (and reserve it with an
// offer that names one); the seller adds or removes upcoming expos from the calendar.
export default function ExpoPickupSection({ listing, category, pickups, onChange, className = '' }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [expos, setExpos] = useState(null);
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isOwn = listing.isOwn;

  useEffect(() => {
    if (!isOwn) return undefined;
    let active = true;
    getExpos().then((all) => active && setExpos(all.filter(upcoming))).catch(() => active && setExpos([]));
    return () => { active = false; };
  }, [isOwn]);

  if (!isOwn && pickups.length === 0) return null;
  if (isOwn && (expos === null || (expos.length === 0 && pickups.length === 0))) return null;
  if (['sold', 'expired'].includes(listing.status) && pickups.length === 0) return null;

  const bringing = new Set(pickups.map((pickup) => pickup.expo.id));
  const add = async (event) => {
    event.preventDefault();
    if (!choice) return;
    setBusy(true);
    setError('');
    try {
      await addExpoPickup({ expo: Number(choice), listingType: category, listingId: listing.id });
      setChoice('');
      onChange();
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (pickup) => {
    setBusy(true);
    try {
      await removeExpoPickup(pickup.id);
      onChange();
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`expo-pickup ${className}`.trim()} aria-labelledby="expo-pickup-title" data-tone="teal">
      <h2 id="expo-pickup-title">{t('expoPickup.title')}</h2>
      <p>{isOwn ? t('expoPickup.sellerHint') : t('expoPickup.buyerHint')}</p>
      {pickups.length > 0 && (
        <ul className="expo-pickup-list">
          {pickups.map((pickup) => (
            <li key={pickup.id}>
              <Link to={`/expos/${pickup.expo.id}`}>{expoName(pickup.expo, language)}</Link>
              <span className="tool-meta">{expoDates(pickup.expo, language)}{pickup.expo.venue ? ` · ${pickup.expo.venue}` : ''}</span>
              {isOwn && <button type="button" className="expo-pickup-remove" disabled={busy} onClick={() => remove(pickup)}>{t('expoPickup.remove')}</button>}
            </li>
          ))}
        </ul>
      )}
      {isOwn && expos.some((expo) => !bringing.has(expo.id)) && !['sold', 'expired'].includes(listing.status) && (
        <form className="expo-pickup-add" onSubmit={add}>
          <label>
            <span>{t('expoPickup.bringTo')}</span>
            <select value={choice} onChange={(event) => setChoice(event.target.value)}>
              <option value="">{t('expoPickup.chooseExpo')}</option>
              {expos.filter((expo) => !bringing.has(expo.id)).map((expo) => (
                <option key={expo.id} value={expo.id}>{expoName(expo, language)} · {expoDates(expo, language)}</option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={busy || !choice}>{t('expoPickup.add')}</button>
        </form>
      )}
      {error && <p className="action-panel-error" role="alert">{error}</p>}
    </section>
  );
}
