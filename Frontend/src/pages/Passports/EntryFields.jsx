import { useTranslation } from 'react-i18next';

const KINDS = ['fed', 'refused', 'shed', 'weight', 'note'];

// The fields of one log line. `allowWeight` is off when logging for many animals at once, since
// each animal weighs something different.
export default function EntryFields({ values, onChange, allowWeight = true }) {
  const { t } = useTranslation();
  const set = (name) => (event) => onChange({ ...values, [name]: event.target.value });
  const kinds = allowWeight ? KINDS : KINDS.filter((kind) => kind !== 'weight');
  const showFood = values.kind === 'fed' || values.kind === 'refused';
  return (
    <div className="tool-form-row">
      <label>
        <span>{t('passports.kind')}</span>
        <select value={values.kind} onChange={set('kind')}>
          {kinds.map((kind) => <option key={kind} value={kind}>{t(`passports.kinds.${kind}`)}</option>)}
        </select>
      </label>
      <label>
        <span>{t('passports.date')}</span>
        <input type="date" value={values.date} max={values.maxDate} onChange={set('date')} required />
      </label>
      {showFood && (
        <label>
          <span>{t('passports.food')}</span>
          <input value={values.food} maxLength={80} onChange={set('food')} placeholder={t('passports.foodPlaceholder')} />
        </label>
      )}
      {values.kind === 'weight' && (
        <label>
          <span>{t('passports.weight')}</span>
          <input type="number" inputMode="decimal" min="0" step="0.1" value={values.weightGrams} onChange={set('weightGrams')} required />
        </label>
      )}
      <label>
        <span>{t('passports.note')}</span>
        <input value={values.note} maxLength={300} onChange={set('note')} placeholder={t('passports.notePlaceholder')} />
      </label>
    </div>
  );
}
