import '../Tools/ToolPage.css';
import './Species.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getCareSheet, getSpeciesInfo } from '../../api/sellerToolsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import { speciesKind, speciesTone } from '../../components/art/speciesArt';
import BackLink from '../../components/ui/BackLink';
import EmptyState from '../../components/ui/EmptyState';
import SectionHeading from '../../components/ui/SectionHeading';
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
        <EmptyState
          tone="error"
          title={error === 'notFound' ? t('sellerTools.species.notFound') : errorText(t, error)}
          actions={<Link to="/marketplace">{t('siteFooter.browse')}</Link>}
        />
      </div></div>
    );
  }
  if (!species) return <div className="tool-page"><div className="tool-page-inner"><p role="status">{t('sellerTools.loading')}</p></div></div>;

  const name = getSpeciesLabel(t, species.name);
  const tone = speciesTone(species.name);
  const facts = FACTS.filter((field) => text(field));
  const sections = SECTIONS.filter((field) => text(field));
  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <BackLink to="/marketplace">{t('sellerTools.species.back')}</BackLink>
        <header className="species-head" data-tone={tone}>
          <SpeciesTile name={species.name} tone={tone} className="species-head-art" />
          <div className="species-head-text">
            <h1>{name}</h1>
            {sheet && text('summary') && <p className="species-summary">{text('summary')}</p>}
            <div className="species-head-actions">
              <Link to={buildMarketplaceUrl('', [{ type: 'species', value: species.name }])}>
                {t('sellerTools.species.forSale', { count: species.listing_count || 0, name })}
              </Link>
              <Link to="/wanted">{t('sellerTools.species.wanted')}</Link>
            </div>
          </div>
        </header>

        {sheet === undefined && <p role="status">{t('sellerTools.loading')}</p>}
        {sheet === null && (
          <section aria-labelledby="care-title">
            <SectionHeading id="care-title" title={t('sellerTools.species.careTitle')} />
            <EmptyState
              art={speciesKind(species.name)}
              color={tone}
              actions={(
                <>
                  <Link to="/tools/pairing-calculator">{t('pairing.footerLink')}</Link>
                  <Link to="/vets">{t('vets.footerLink')}</Link>
                </>
              )}
            >
              {t('sellerTools.species.noCare')}
            </EmptyState>
          </section>
        )}
        {sheet && (
          <section aria-labelledby="care-title">
            <SectionHeading id="care-title" title={t('sellerTools.species.careTitle')} />
            <div className={facts.length > 0 ? 'tool-split' : 'tool-stack'}>
              <div className="tool-stack">
                {sections.map((field) => (
                  <section key={field} className="tool-card">
                    <h2>{t(`sellerTools.species.facts.${field}`)}</h2>
                    <p className="species-prose">{text(field)}</p>
                  </section>
                ))}
                <p className="tool-meta">
                  {sheet.written_by && <span>{t('sellerTools.species.writtenBy', { name: sheet.written_by })}</span>}
                  <span>{t('sellerTools.species.updated', { date: formatDate(new Date(sheet.updated_at), i18n.resolvedLanguage) })}</span>
                </p>
              </div>
              {facts.length > 0 && (
                <aside className="species-aside">
                  <dl className="species-facts" data-tone={tone}>
                    {facts.map((field) => (
                      <div key={field}>
                        <dt>{t(`sellerTools.species.facts.${field}`)}</dt>
                        <dd>{text(field)}</dd>
                      </div>
                    ))}
                  </dl>
                </aside>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
