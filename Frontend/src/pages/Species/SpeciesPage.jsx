import '../Tools/ToolPage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getCareSheet, getSpeciesInfo } from '../../api/sellerToolsApi';
import BackLink from '../../components/ui/BackLink';
import { getSpeciesLabel } from '../../constants/species';
import { formatDate } from '../../utils/auctionFormat';
import { buildMarketplaceUrl } from '../../utils/marketplaceSearch';
import { errorText, toErrorState } from '../../utils/errorState';

const FACTS = ['temperature', 'humidity', 'lifespan', 'adult_size'];
const SECTIONS = ['diet', 'enclosure'];

// A species' page (#51): its care sheet in the reader's language, when staff have published one,
// and a way into the listings of that species.
export default function SpeciesPage({ speciesId }) {
  const { t, i18n } = useTranslation();
  const [species, setSpecies] = useState(null);
  const [sheet, setSheet] = useState(undefined); // undefined loading, null none
  const [error, setError] = useState(null);
  const language = i18n.resolvedLanguage === 'zh' ? 'zh' : 'en';

  useEffect(() => {
    let active = true;
    getSpeciesInfo(speciesId)
      .then((info) => {
        if (!active) return;
        setSpecies(info);
        if (!info.has_care_sheet) {
          setSheet(null);
          return;
        }
        getCareSheet(speciesId).then((data) => active && setSheet(data)).catch(() => active && setSheet(null));
      })
      .catch((caught) => active && setError(caught.status === 404 ? 'notFound' : toErrorState(caught, 'sellerTools.species.loadError')));
    return () => { active = false; };
  }, [speciesId]);

  // A field in the reader's language, or the other one if only that was written.
  const text = (field) => sheet?.[field]?.[language] || sheet?.[field]?.[language === 'zh' ? 'en' : 'zh'] || '';

  if (error) {
    return (
      <div className="tool-page"><div className="tool-page-inner">
        <BackLink to="/marketplace">{t('sellerTools.species.back')}</BackLink>
        <p className="tool-error" role="alert">{error === 'notFound' ? t('sellerTools.species.notFound') : errorText(t, error)}</p>
      </div></div>
    );
  }
  if (!species) return <div className="tool-page"><div className="tool-page-inner"><p role="status">{t('sellerTools.loading')}</p></div></div>;

  const name = getSpeciesLabel(t, species.name);
  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <BackLink to="/marketplace">{t('sellerTools.species.back')}</BackLink>
        <h1>{name}</h1>
        <div className="tool-actions">
          <Link to={buildMarketplaceUrl('', [{ type: 'species', value: species.name }])}>
            {t('sellerTools.species.forSale', { count: species.listing_count || 0, name })}
          </Link>
          <Link to="/wanted">{t('sellerTools.species.wanted')}</Link>
        </div>

        {sheet === undefined && <p role="status">{t('sellerTools.loading')}</p>}
        {sheet === null && (
          <section className="tool-card">
            <h2>{t('sellerTools.species.careTitle')}</h2>
            <p>{t('sellerTools.species.noCare')}</p>
          </section>
        )}
        {sheet && (
          <>
            {text('summary') && <p className="tool-page-lead" style={{ whiteSpace: 'pre-line' }}>{text('summary')}</p>}
            <section className="tool-card" aria-labelledby="care-facts">
              <h2 id="care-facts">{t('sellerTools.species.careTitle')}</h2>
              <dl className="tool-meta" style={{ display: 'grid', gap: '6px', margin: 0 }}>
                {FACTS.filter((field) => text(field)).map((field) => (
                  <div key={field}>
                    <dt style={{ fontWeight: 600, color: 'var(--color-text)' }}>{t(`sellerTools.species.facts.${field}`)}</dt>
                    <dd style={{ margin: 0 }}>{text(field)}</dd>
                  </div>
                ))}
              </dl>
            </section>
            {SECTIONS.filter((field) => text(field)).map((field) => (
              <section key={field} className="tool-card">
                <h2>{t(`sellerTools.species.facts.${field}`)}</h2>
                <p style={{ whiteSpace: 'pre-line' }}>{text(field)}</p>
              </section>
            ))}
            <p className="tool-meta">
              {sheet.written_by && <span>{t('sellerTools.species.writtenBy', { name: sheet.written_by })}</span>}
              <span>{t('sellerTools.species.updated', { date: formatDate(new Date(sheet.updated_at), i18n.resolvedLanguage) })}</span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
