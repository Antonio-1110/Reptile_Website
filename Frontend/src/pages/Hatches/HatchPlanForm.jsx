import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { createHatchPlan } from '../../api/hatchesApi';
import { getSpecies } from '../../api/listingsApi';
import { LOCATIONS, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';

const EMPTY = {
  title: '', species: '', female: '', male: '', expectedHatch: '', priceFrom: '', priceTo: '', maxSpots: '', location: 'OTH', description: '',
};

// "Announce a pairing": the breeder's planned clutch, which buyers can then queue for.
export default function HatchPlanForm({ onCreated }) {
  const { t } = useTranslation();
  const [values, setValues] = useState(EMPTY);
  const [speciesList, setSpeciesList] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getSpecies().then(setSpeciesList).catch(() => {});
  }, []);

  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const trimmed = { ...values, title: values.title.trim(), female: values.female.trim(), male: values.male.trim() };
    if (!trimmed.title || !trimmed.species || !trimmed.female || !trimmed.male) {
      setError(t('hatches.form.required'));
      return;
    }
    if (trimmed.priceFrom !== '' && trimmed.priceTo !== '' && Number(trimmed.priceTo) < Number(trimmed.priceFrom)) {
      setError(t('hatches.form.priceOrder'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const plan = await createHatchPlan(trimmed);
      setValues(EMPTY);
      onCreated(plan);
    } catch (caught) {
      setError(caught.message || t('hatches.form.error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="tool-card tool-form" onSubmit={submit} noValidate>
      <h2>{t('hatches.form.title')}</h2>
      <label>
        <span>{t('hatches.form.titleLabel')}</span>
        <input value={values.title} onChange={set('title')} maxLength={120} placeholder={t('hatches.form.titlePlaceholder')} required />
      </label>
      <label>
        <span>{t('hatches.form.speciesLabel')}</span>
        <select value={values.species} onChange={set('species')} required>
          <option value="">{t('hatches.form.chooseSpecies')}</option>
          {speciesList.map((species) => <option key={species.id} value={species.id}>{getSpeciesLabel(t, species.name)}</option>)}
        </select>
      </label>
      <div className="tool-form-row">
        <label>
          <span>{t('hatches.form.femaleLabel')}</span>
          <input value={values.female} onChange={set('female')} maxLength={200} placeholder={t('hatches.form.femalePlaceholder')} required />
        </label>
        <label>
          <span>{t('hatches.form.maleLabel')}</span>
          <input value={values.male} onChange={set('male')} maxLength={200} placeholder={t('hatches.form.malePlaceholder')} required />
        </label>
      </div>
      <p className="tool-page-lead"><Link to="/tools/pairing-calculator">{t('hatches.form.calculatorHint')}</Link></p>
      <div className="tool-form-row">
        <label>
          <span>{t('hatches.form.expectedLabel')}</span>
          <input type="month" value={values.expectedHatch} onChange={set('expectedHatch')} />
        </label>
        <label>
          <span>{t('hatches.form.priceFromLabel')}</span>
          <input type="number" inputMode="numeric" min="0" value={values.priceFrom} onChange={set('priceFrom')} />
        </label>
        <label>
          <span>{t('hatches.form.priceToLabel')}</span>
          <input type="number" inputMode="numeric" min="0" value={values.priceTo} onChange={set('priceTo')} />
        </label>
      </div>
      <div className="tool-form-row">
        <label>
          <span>{t('hatches.form.maxSpotsLabel')}</span>
          <input type="number" inputMode="numeric" min="1" max="500" value={values.maxSpots} onChange={set('maxSpots')} aria-describedby="hatch-spots-hint" />
          <small id="hatch-spots-hint">{t('hatches.form.maxSpotsHint')}</small>
        </label>
        <label>
          <span>{t('hatches.form.locationLabel')}</span>
          <select value={values.location} onChange={set('location')}>
            {LOCATIONS.map(({ key, code }) => <option key={code} value={code}>{getLocationLabel(t, key)}</option>)}
          </select>
        </label>
      </div>
      <label>
        <span>{t('hatches.form.descriptionLabel')}</span>
        <textarea rows={4} maxLength={2000} value={values.description} onChange={set('description')} placeholder={t('hatches.form.descriptionPlaceholder')} />
      </label>
      <p className="tool-page-lead">{t('hatches.form.privacy')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      <div className="tool-actions">
        <button type="submit" disabled={saving}>{saving ? t('hatches.saving') : t('hatches.form.submit')}</button>
      </div>
    </form>
  );
}
