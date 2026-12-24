import '../Tools/ToolPage.css';
import './VetsPage.css';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getVetClinics } from '../../api/vetsApi';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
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

  // The list is already sorted by city, so each city's clinics arrive together.
  // (Map.groupBy isn't in older browsers yet.)
  const groups = new Map();
  shown?.forEach((clinic) => groups.set(clinic.city, [...(groups.get(clinic.city) || []), clinic]));

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero title={t('vets.title')} lead={t('vets.lead')} scene="vets" tone="plum" />

        <div className="vets-bar">
          <p className="vets-call-first" role="note" data-tone="amber">{t('vets.callFirst')}</p>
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
        </div>

        {error && (
          <EmptyState
            tone="error"
            title={errorText(t, error)}
            actions={<button type="button" onClick={load}>{t('listings.retry')}</button>}
          />
        )}
        {!error && clinics === null && <p role="status">{t('vets.loading')}</p>}
        {clinics?.length === 0 && (
          <EmptyState
            art="turtle"
            color="plum"
            title={t('vets.empty')}
            actions={<a href={`mailto:${SUPPORT_EMAIL}`}>{t('vets.suggestLink')}</a>}
          />
        )}

        <div className="vets-cities">
          {[...groups].map(([code, list]) => (
            <section key={code} className="vets-city" data-size={Math.min(list.length, 4)} aria-labelledby={`vets-${code}`}>
              <SectionHeading id={`vets-${code}`} title={cityLabel(code)} count={list.length} />
              <ul>
                {list.map((clinic) => {
                  const englishName = language === 'en' && clinic.name_en;
                  const note = language === 'zh' ? clinic.note_zh : clinic.note_en || clinic.note_zh;
                  return (
                    <li key={clinic.id} className="tool-card vets-clinic">
                      <div>
                        <h3>{englishName || clinic.name_zh}</h3>
                        {englishName && <p className="vets-other-name" lang="zh-Hant">{clinic.name_zh}</p>}
                      </div>
                      <div>
                        {note && <p>{note}</p>}
                        {clinic.address && <p className="vets-address" lang="zh-Hant">{clinic.address}</p>}
                      </div>
                      <div className="vets-contact">
                        {clinic.phone && <a className="tool-primary vets-call" href={telHref(clinic.phone)}>{t('vets.call', { phone: clinic.phone })}</a>}
                        <div className="tool-actions">
                          <a href={mapUrl(clinic)} target="_blank" rel="noopener noreferrer">{t('vets.map')}</a>
                          {clinic.website && <a href={clinic.website} target="_blank" rel="noopener noreferrer">{t('vets.website')}</a>}
                        </div>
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
            </section>
          ))}
        </div>

        {clinics?.length !== 0 && (
          <p className="vets-suggest">
            {t('vets.suggest')} <a href={`mailto:${SUPPORT_EMAIL}`}>{t('vets.suggestLink')}</a>
          </p>
        )}
      </div>
    </div>
  );
}
