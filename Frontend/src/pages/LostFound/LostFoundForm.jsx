import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createLostFound, setLostFoundPhoto } from '../../api/keeperToolsApi';
import { getSpecies } from '../../api/listingsApi';
import { todayIso } from '../../api/passportsApi';
import { LOCATIONS, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';

const EMPTY = { kind: 'lost', species: '', animal: '', description: '', city: 'TPE', area: '', happenedOn: todayIso() };

// "Post a lost or found reptile": what it looks like, the city and district (never an address), and
// an optional photo. People who can help reply privately.
export default function LostFoundForm({ onCreated }) {
  const { t } = useTranslation();
  const [values, setValues] = useState(EMPTY);
  const [photo, setPhoto] = useState(null);
  const [speciesList, setSpeciesList] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { getSpecies().then(setSpeciesList).catch(() => {}); }, []);
  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!values.animal.trim()) {
      setError(t('lostFound.animalRequired'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      let post = await createLostFound(values);
      if (photo) post = await setLostFoundPhoto(post.id, photo).catch(() => post);
      onCreated(post);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="tool-card tool-form" onSubmit={submit} noValidate>
      <h2>{t('lostFound.formTitle')}</h2>
      <fieldset className="lost-found-kind">
        <legend>{t('lostFound.kindLabel')}</legend>
        {['lost', 'found'].map((kind) => (
          <label key={kind} className={`quiz-option${values.kind === kind ? ' is-chosen' : ''}`}>
            <input type="radio" name="kind" value={kind} checked={values.kind === kind} onChange={set('kind')} />
            <span>{t(`lostFound.kindChoice.${kind}`)}</span>
          </label>
        ))}
      </fieldset>
      <label>
        {t('lostFound.animal')}
        <input value={values.animal} maxLength={120} onChange={set('animal')} placeholder={t('lostFound.animalPlaceholder')} required />
      </label>
      <div className="tool-form-row">
        <label>
          {t('lostFound.species')}
          <select value={values.species} onChange={set('species')}>
            <option value="">{t('lostFound.speciesUnknown')}</option>
            {speciesList.map((item) => <option key={item.id} value={item.id}>{getSpeciesLabel(t, item.name)}</option>)}
          </select>
        </label>
        <label>
          {values.kind === 'lost' ? t('lostFound.dateLost') : t('lostFound.dateFound')}
          <input type="date" value={values.happenedOn} max={todayIso()} onChange={set('happenedOn')} />
        </label>
      </div>
      <div className="tool-form-row">
        <label>
          {t('lostFound.city')}
          <select value={values.city} onChange={set('city')}>
            {LOCATIONS.map(({ key, code }) => <option key={code} value={code}>{getLocationLabel(t, key)}</option>)}
          </select>
        </label>
        <label>
          {t('lostFound.area')}
          <input value={values.area} maxLength={60} onChange={set('area')} placeholder={t('lostFound.areaPlaceholder')} />
        </label>
      </div>
      <label>
        {t('lostFound.description')}
        <textarea rows={4} maxLength={2000} value={values.description} onChange={set('description')} placeholder={t('lostFound.descriptionPlaceholder')} />
      </label>
      <label>
        {t('lostFound.photo')}
        <input type="file" accept="image/*" onChange={(event) => setPhoto(event.target.files?.[0] || null)} />
      </label>
      <p className="tool-meta">{t('lostFound.privacyHint')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      <div className="tool-actions">
        <button type="submit" disabled={saving}>{saving ? t('passports.saving') : t('lostFound.post')}</button>
      </div>
    </form>
  );
}
