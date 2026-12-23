import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getSpecies } from '../../api/listingsApi';
import { createWanted } from '../../api/sellerToolsApi';
import { LOCATIONS, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';

const EMPTY = { title: '', description: '', species: '', budgetMax: '', location: 'OTH' };

// "Post a wanted ad": what the buyer is looking for. Sellers who have it reply on the site.
export default function WantedAdForm({ onCreated }) {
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
    if (!values.title.trim()) {
      setError(t('sellerTools.wanted.titleRequired'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const ad = await createWanted({ ...values, title: values.title.trim() });
      setValues(EMPTY);
      onCreated(ad);
    } catch (caught) {
      setError(caught.message || t('sellerTools.wanted.postError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="tool-card tool-form" onSubmit={submit} noValidate>
      <h2>{t('sellerTools.wanted.formTitle')}</h2>
      <label>
        <span>{t('sellerTools.wanted.titleLabel')}</span>
        <input value={values.title} onChange={set('title')} maxLength={120} placeholder={t('sellerTools.wanted.titlePlaceholder')} required />
      </label>
      <div className="tool-form-row">
        <label>
          <span>{t('sellerTools.wanted.speciesLabel')}</span>
          <select value={values.species} onChange={set('species')}>
            <option value="">{t('sellerTools.wanted.anySpecies')}</option>
            {speciesList.map((species) => <option key={species.id} value={species.id}>{getSpeciesLabel(t, species.name)}</option>)}
          </select>
        </label>
        <label>
          <span>{t('sellerTools.wanted.budgetLabel')}</span>
          <input type="number" inputMode="numeric" min="0" value={values.budgetMax} onChange={set('budgetMax')} />
        </label>
        <label>
          <span>{t('sellerTools.wanted.locationLabel')}</span>
          <select value={values.location} onChange={set('location')}>
            {LOCATIONS.map(({ key, code }) => <option key={code} value={code}>{getLocationLabel(t, key)}</option>)}
          </select>
        </label>
      </div>
      <label>
        <span>{t('sellerTools.wanted.descriptionLabel')}</span>
        <textarea rows={4} maxLength={2000} value={values.description} onChange={set('description')} placeholder={t('sellerTools.wanted.descriptionPlaceholder')} />
      </label>
      <p className="tool-page-lead">{t('sellerTools.wanted.privacy')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      <div className="tool-actions">
        <button type="submit" disabled={saving}>{saving ? t('sellerTools.saving') : t('sellerTools.wanted.post')}</button>
      </div>
    </form>
  );
}
