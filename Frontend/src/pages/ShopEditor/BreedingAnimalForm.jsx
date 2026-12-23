import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorText, toErrorState } from '../../utils/errorState';

const SEXES = ['male', 'female', 'unknown'];

// Adding or editing one breeding animal. `onSave(fields, photo, removePhoto)` may throw; field errors
// from the server show next to their inputs.
export default function BreedingAnimalForm({ animal = null, onSave, onCancel }) {
  const { t } = useTranslation();
  const [fields, setFields] = useState({
    name: animal?.name || '',
    species: animal?.species || '',
    morph: animal?.morph || '',
    sex: animal?.sex || 'unknown',
    note: animal?.note || '',
  });
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // The chosen file's preview is revoked when it's replaced or the form closes.
  useEffect(() => {
    if (!photo) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const set = (name) => (event) => setFields((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...fields, name: fields.name.trim() }, photo, removePhoto);
    } catch (caught) {
      setError({ ...toErrorState(caught, 'shop.editor.animalError'), fields: caught.fields || {} });
      setSaving(false);
    }
  };

  const fieldError = (name) => error?.fields?.[name] && <span className="tool-error" role="alert">{error.fields[name]}</span>;
  const shownPhoto = preview || (!removePhoto && animal?.photoUrl) || '';

  return (
    <form className="tool-form shop-editor-animal-form" onSubmit={submit}>
      <h3>{animal ? t('shop.editor.editAnimalHeading', { name: animal.name }) : t('shop.editor.addAnimalHeading')}</h3>
      <label>
        <span>{t('shop.editor.fields.name')} <span className="shop-editor-required" aria-hidden="true">*</span></span>
        <input required maxLength={60} value={fields.name} onChange={set('name')} placeholder={t('shop.editor.placeholders.name')} />
        {fieldError('name')}
      </label>
      <div className="tool-form-row">
        <label>
          {t('shop.editor.fields.species')}
          <input maxLength={100} value={fields.species} onChange={set('species')} placeholder={t('shop.editor.placeholders.species')} />
        </label>
        <label>
          {t('shop.editor.fields.morph')}
          <input maxLength={150} value={fields.morph} onChange={set('morph')} placeholder={t('shop.editor.placeholders.morph')} />
        </label>
        <label>
          {t('shop.editor.fields.sex')}
          <select value={fields.sex} onChange={set('sex')}>
            {SEXES.map((sex) => <option key={sex} value={sex}>{t(`shop.sex.${sex}`)}</option>)}
          </select>
        </label>
      </div>
      <label>
        {t('shop.editor.fields.note')}
        <input maxLength={300} value={fields.note} onChange={set('note')} placeholder={t('shop.editor.placeholders.note')} />
        {fieldError('note')}
      </label>
      <div className="shop-editor-photo-row">
        {shownPhoto && <img className="shop-editor-animal-photo" src={shownPhoto} alt="" />}
        <label className="shop-editor-file">
          {t(shownPhoto ? 'shop.editor.changePhoto' : 'shop.editor.addPhoto')}
          <input
            type="file"
            accept="image/*"
            onChange={(event) => {
              setPhoto(event.target.files?.[0] || null);
              setRemovePhoto(false);
            }}
          />
        </label>
        {shownPhoto && (
          <button
            type="button"
            onClick={() => {
              setPhoto(null);
              setRemovePhoto(Boolean(animal?.photoUrl));
            }}
          >
            {t('shop.editor.removePhoto')}
          </button>
        )}
      </div>
      {fieldError('photo')}
      {error && !Object.keys(error.fields).length && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
      <div className="tool-actions">
        <button type="submit" disabled={saving}>{saving ? t('shop.editor.saving') : t('shop.editor.saveAnimal')}</button>
        <button type="button" disabled={saving} onClick={onCancel}>{t('shop.editor.cancel')}</button>
      </div>
    </form>
  );
}
