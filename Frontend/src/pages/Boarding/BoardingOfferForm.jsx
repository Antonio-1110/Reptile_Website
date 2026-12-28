import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { saveBoardingOffer } from '../../api/keeperToolsApi';
import { LOCATIONS, getLocationLabel } from '../../constants/locations';
import { ANIMAL_GROUPS, CARE_AT } from './boarding';

const fromOffer = (offer) => ({
  city: offer?.city || 'TPE',
  area: offer?.area || '',
  animalGroups: offer?.animalGroups || [],
  careAt: offer?.careAt || 'sitter',
  priceNote: offer?.priceNote || '',
  maxAnimals: offer?.maxAnimals || 3,
  description: offer?.description || '',
  isActive: offer ? offer.isActive : true,
});

// A keeper's one boarding offer: where, which animals, how many and roughly what it costs.
export default function BoardingOfferForm({ offer, onSaved }) {
  const { t } = useTranslation();
  const [values, setValues] = useState(() => fromOffer(offer));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  const toggleGroup = (group) => setValues((current) => ({
    ...current,
    animalGroups: current.animalGroups.includes(group) ? current.animalGroups.filter((item) => item !== group) : [...current.animalGroups, group],
  }));

  const submit = async (event) => {
    event.preventDefault();
    if (values.animalGroups.length === 0) {
      setError(t('boarding.groupsRequired'));
      return;
    }
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      onSaved(await saveBoardingOffer(offer?.id, values));
      setSaved(true);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="tool-card tool-form" onSubmit={submit} noValidate>
      <h2>{offer ? t('boarding.editOffer') : t('boarding.newOffer')}</h2>
      <p className="tool-meta">{t('boarding.offerHint')}</p>
      <fieldset className="lost-found-kind">
        <legend>{t('boarding.groupsLabel')}</legend>
        {ANIMAL_GROUPS.map((group) => (
          <label key={group} className={`quiz-option${values.animalGroups.includes(group) ? ' is-chosen' : ''}`}>
            <input type="checkbox" checked={values.animalGroups.includes(group)} onChange={() => toggleGroup(group)} />
            <span>{t(`boarding.groups.${group}`)}</span>
          </label>
        ))}
      </fieldset>
      <div className="tool-form-row">
        <label>
          {t('lostFound.city')}
          <select value={values.city} onChange={set('city')}>
            {LOCATIONS.map(({ key, code }) => <option key={code} value={code}>{getLocationLabel(t, key)}</option>)}
          </select>
        </label>
        <label>
          {t('lostFound.area')}
          <input value={values.area} maxLength={60} onChange={set('area')} placeholder={t('boarding.areaPlaceholder')} />
        </label>
      </div>
      <div className="tool-form-row">
        <label>
          {t('boarding.careAtLabel')}
          <select value={values.careAt} onChange={set('careAt')}>
            {CARE_AT.map((value) => <option key={value} value={value}>{t(`boarding.careAt.${value}`)}</option>)}
          </select>
        </label>
        <label>
          {t('boarding.maxAnimals')}
          <input type="number" min={1} max={50} value={values.maxAnimals} onChange={set('maxAnimals')} />
        </label>
      </div>
      <label>
        {t('boarding.priceNote')}
        <input value={values.priceNote} maxLength={80} onChange={set('priceNote')} placeholder={t('boarding.priceNotePlaceholder')} />
      </label>
      <label>
        {t('boarding.description')}
        <textarea rows={5} maxLength={1500} value={values.description} onChange={set('description')} placeholder={t('boarding.descriptionPlaceholder')} />
      </label>
      <label className="boarding-check">
        <input type="checkbox" checked={values.isActive} onChange={set('isActive')} />
        <span>{t('boarding.isActive')}</span>
      </label>
      <p className="tool-meta">{t('lostFound.privacyHint')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      {saved && <p className="tool-success" role="status">{t('boarding.saved')}</p>}
      <div className="tool-actions">
        <button type="submit" className="tool-primary" disabled={saving}>{saving ? t('passports.saving') : t('boarding.save')}</button>
      </div>
    </form>
  );
}
