import '../Tools/ToolPage.css';
import './VetsPage.css';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getVetClinics } from '../../api/vetsApi';
import { LOCATIONS, getLocationKey, getLocationLabel } from '../../constants/locations';
import { SUPPORT_EMAIL } from '../../constants/site';
import usePageMeta from '../../hooks/usePageMeta';
import { intlLocale } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import { mapUrl, telHref } from './vetLinks';

const cityOrder = Object.fromEntries(LOCATIONS.map(({ code }, index) => [code, index]));
const byCity = (a, b) => (cityOrder[a.city] ?? 99) - (cityOrder[b.city] ?? 99);

function checkedDate(date, language) {
  return new Intl.DateTimeFormat(intlLocale(language), { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`));
}

// Clinics in Taiwan that treat reptiles, by city. People open this when an animal is sick, so every
// clinic shows where its details came from and when they were last checked.
export default function VetsPage() {
  const { t, i18n } = useTranslation();
  const [clinics, setClinics] = useState(null);
  const [error, setError] = useState(null);
  const [city, setCity] = useState('');
  const language = i18n.resolvedLanguage === 'zh' ? 'zh' : 'en';
  usePageMeta(t('vets.pageTitle'), t('vets.metaDescription'));

  const load = () => {
    setError(null);
    getVetClinics()
      .then((list) => setClinics([...list].sort(byCity)))
      .catch((caught) => setError(toErrorState(caught, 'vets.loadError')));
  };
  useEffect(load, []);

  const cities = useMemo(() => {
    const counts = new Map();
    clinics?.forEach((clinic) => counts.set(clinic.city, (counts.get(clinic.city) || 0) + 1));
    return [...counts.entries()];
  }, [clinics]);
  const shown = clinics?.filter((clinic) => !city || clinic.city === city);
  const cityLabel = (code) => getLocationLabel(t, getLocationKey(code) || code);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <h1>{t('vets.title')}</h1>
        <p className="tool-page-lead">{t('vets.lead')}</p>
        <p className="vets-call-first" role="note">{t('vets.callFirst')}</p>

        {error && (
          <div className="tool-card">
            <p className="tool-error" role="alert">{errorText(t, error)}</p>
            <div className="tool-actions"><button type="button" onClick={load}>{t('listings.retry')}</button></div>
          </div>
        )}
        {!error && clinics === null && <p role="status">{t('vets.loading')}</p>}
        {clinics?.length === 0 && <p className="tool-page-lead">{t('vets.empty')}</p>}

        {cities.length > 1 && (
          <div className="tool-form vets-filter">
            <label>
              {t('vets.area')}
              <select value={city} onChange={(event) => setCity(event.target.value)}>
                <option value="">{t('vets.allAreas', { count: clinics.length })}</option>
                {cities.map(([code, count]) => (
                  <option key={code} value={code}>{t('vets.areaOption', { area: cityLabel(code), count })}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        <ul className="tool-list">
          {shown?.map((clinic) => {
            const englishName = language === 'en' && clinic.name_en;
            const note = language === 'zh' ? clinic.note_zh : clinic.note_en || clinic.note_zh;
            return (
              <li key={clinic.id} className="tool-card">
                <h2>{englishName || clinic.name_zh}</h2>
                {englishName && <p className="vets-other-name" lang="zh-Hant">{clinic.name_zh}</p>}
                <div className="tool-meta">
                  <span>{cityLabel(clinic.city)}</span>
                  {clinic.address && <span lang="zh-Hant">{clinic.address}</span>}
                </div>
                {note && <p>{note}</p>}
                <div className="tool-actions">
                  {clinic.phone && <a className="tool-primary" href={telHref(clinic.phone)}>{t('vets.call', { phone: clinic.phone })}</a>}
                  <a href={mapUrl(clinic)} target="_blank" rel="noopener noreferrer">{t('vets.map')}</a>
                  {clinic.website && <a href={clinic.website} target="_blank" rel="noopener noreferrer">{t('vets.website')}</a>}
                </div>
                <p className="vets-checked">
                  {t('vets.checked', { date: checkedDate(clinic.checked_on, i18n.resolvedLanguage) })}
                  {' · '}
                  <a href={clinic.source_url} target="_blank" rel="noopener noreferrer">{t('vets.source')}</a>
                </p>
              </li>
            );
          })}
        </ul>

        <p className="tool-page-lead">
          {t('vets.suggest')} <a href={`mailto:${SUPPORT_EMAIL}`}>{t('vets.suggestLink')}</a>
        </p>
      </div>
    </div>
  );
}
