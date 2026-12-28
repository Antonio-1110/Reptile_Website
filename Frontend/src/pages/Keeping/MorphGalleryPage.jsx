import '../Tools/ToolPage.css';
import './Keeping.css';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getGenes } from '../../api/geneticsApi';
import { getSpecies } from '../../api/listingsApi';
import { speciesTone } from '../../components/art/speciesArt';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';
import { geneLabel } from '../../utils/geneNames';

const matches = (gene, term) => !term || [gene.name, gene.nameZh, ...gene.aliases].some((name) => name?.toLowerCase().includes(term));

// 品系圖鑑: every morph in the gene catalog, by species. Each opens a page with its genes, photos of
// animals that carry it and what's for sale now.
export default function MorphGalleryPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  usePageMeta(t('morphs.title'), t('morphs.lead'));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [term, setTerm] = useState('');

  const load = () => {
    setError(null);
    Promise.all([getGenes(), getSpecies()])
      .then(([genes, species]) => setData({ genes, species: new Map(species.map((item) => [item.id, item.name])) }))
      .catch((caught) => setError(toErrorState(caught, 'morphs.loadError')));
  };
  useEffect(load, []);

  const groups = useMemo(() => {
    if (!data) return [];
    const needle = term.trim().toLowerCase();
    const bySpecies = new Map();
    data.genes.filter((gene) => matches(gene, needle)).forEach((gene) => {
      if (!bySpecies.has(gene.species)) bySpecies.set(gene.species, []);
      bySpecies.get(gene.species).push(gene);
    });
    return [...bySpecies.entries()]
      .map(([id, genes]) => ({ id, name: data.species.get(id) || '', genes }))
      .sort((a, b) => b.genes.length - a.genes.length);
  }, [data, term]);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero title={t('morphs.title')} lead={t('morphs.lead')} scene="pairing" tone="plum" actions={<Link to="/tools/pairing-calculator">{t('morphs.calculator')}</Link>} />
        {error && <EmptyState tone="error" title={errorText(t, error)} actions={<button type="button" onClick={load}>{t('listings.retry')}</button>} />}
        {!error && !data && <p role="status">{t('sellerTools.loading')}</p>}
        {data && (
          <>
            <label className="morph-search">
              {t('morphs.search')}
              <input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder={t('morphs.searchPlaceholder')} />
            </label>
            {groups.length === 0 && <EmptyState art="snake" color="plum" title={t('morphs.noMatches')} />}
            <div className="tool-columns">
              {groups.map((group) => (
                <section key={group.id} className="tool-card morph-species" aria-labelledby={`morph-species-${group.id}`} data-tone={speciesTone(group.name)}>
                  <SectionHeading id={`morph-species-${group.id}`} title={getSpeciesLabel(t, group.name)} count={group.genes.length} />
                  <ul className="morph-chips">
                    {group.genes.map((gene) => (
                      <li key={gene.id}>
                        <Link className="morph-chip" to={`/morphs/${gene.id}`}>
                          <strong>{geneLabel(gene, language)}</strong>
                          <small>{t(`morphs.inheritance.${gene.inheritance}`)}</small>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
