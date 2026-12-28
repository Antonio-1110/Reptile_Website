import '../Tools/ToolPage.css';
import './Keeping.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getGenes } from '../../api/geneticsApi';
import { getListingsPage, getSpecies } from '../../api/listingsApi';
import ListingCard from '../../components/listings/ListingCard';
import ListingGrid from '../../components/listings/ListingGrid';
import BackLink from '../../components/ui/BackLink';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';
import { geneLabel, geneTwoCopyLabel, isChinese } from '../../utils/geneNames';
import { buildMarketplaceUrl } from '../../utils/marketplaceSearch';

// One morph: how it's inherited, its other names, photos of animals carrying it and what's for sale
// now (listings whose genes name it, as the marketplace's morph tag finds them).
export default function MorphPage({ geneId }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [gene, setGene] = useState(null);
  const [speciesName, setSpeciesName] = useState('');
  const [listings, setListings] = useState(null);
  const [error, setError] = useState(null);
  usePageMeta(gene ? `${geneLabel(gene, language)} · ${t('morphs.title')}` : null);

  useEffect(() => {
    let active = true;
    Promise.all([getGenes(), getSpecies()])
      .then(([genes, species]) => {
        if (!active) return;
        const found = genes.find((item) => item.id === geneId);
        if (!found) {
          setError('notFound');
          return;
        }
        const name = species.find((item) => item.id === found.species)?.name || '';
        setGene(found);
        setSpeciesName(name);
        return getListingsPage({ category: 'live_animal', tags: [{ type: 'species', value: name }, { type: 'morph', value: found.name }] })
          .then((page) => active && setListings(page))
          .catch(() => active && setListings({ results: [], count: 0 }));
      })
      .catch((caught) => active && setError(toErrorState(caught, 'morphs.loadError')));
    return () => { active = false; };
  }, [geneId]);

  const back = <BackLink to="/morphs">{t('morphs.back')}</BackLink>;
  if (error) {
    return (
      <div className="tool-page"><div className="tool-page-inner">
        {back}
        <EmptyState tone="error" title={error === 'notFound' ? t('morphs.notFound') : errorText(t, error)} />
      </div></div>
    );
  }
  if (!gene) return <div className="tool-page"><div className="tool-page-inner"><p role="status">{t('sellerTools.loading')}</p></div></div>;

  const zh = isChinese(language);
  const notes = zh && gene.notesZh ? gene.notesZh : gene.notes;
  const otherNames = [zh ? gene.name : gene.nameZh, ...gene.aliases].filter((name) => name && name !== geneLabel(gene, language));
  const photos = (listings?.results || []).filter((listing) => listing.image).slice(0, 12);
  const marketplace = buildMarketplaceUrl('', [{ type: 'species', value: speciesName }, { type: 'morph', value: gene.name }]);
  const facts = [
    [t('morphs.species'), getSpeciesLabel(t, speciesName)],
    [t('morphs.inheritanceLabel'), t(`morphs.inheritance.${gene.inheritance}`)],
    gene.inheritance === 'incomplete_dominant' && [t('morphs.twoCopies'), geneTwoCopyLabel(gene, language)],
    otherNames.length > 0 && [t('morphs.otherNames'), otherNames.join(t('pairingCheck.listSeparator'))],
  ].filter(Boolean);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        {back}
        <PageHero
          title={geneLabel(gene, language)}
          lead={t(`morphs.explain.${gene.inheritance}`, { name: geneLabel(gene, language), super: geneTwoCopyLabel(gene, language) })}
          scene="pairing"
          tone="plum"
          actions={(
            <>
              <Link className="tool-primary" to={marketplace}>{listings?.count ? t('morphs.forSale', { count: listings.count }) : t('morphs.browse')}</Link>
              <Link to="/tools/pairing-calculator">{t('morphs.calculator')}</Link>
            </>
          )}
        >
          <dl className="tool-facts">
            {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {notes && <p className="morph-note">{notes}</p>}
        </PageHero>

        {photos.length > 0 && (
          <section aria-labelledby="morph-photos">
            <SectionHeading id="morph-photos" title={t('morphs.photos')} note={t('morphs.photosNote')} />
            <ul className="morph-photos">
              {photos.map((listing) => (
                <li key={listing.id}>
                  <Link to={`/posts/${listing.id}`} aria-label={listing.title}>
                    <img src={listing.thumbnail || listing.image} alt={listing.title} loading="lazy" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="morph-for-sale">
          <SectionHeading id="morph-for-sale" title={t('morphs.forSaleTitle')} count={listings?.count || 0}>
            {listings?.count > 0 && <Link to={marketplace}>{t('morphs.seeAll')}</Link>}
          </SectionHeading>
          {listings === null && <p role="status">{t('sellerTools.loading')}</p>}
          {listings?.results.length === 0 && (
            <EmptyState art="snake" color="plum" title={t('morphs.noneForSale')} actions={<Link className="empty-state-primary" to="/wanted">{t('morphs.postWanted')}</Link>} />
          )}
          {listings?.results.length > 0 && (
            <ListingGrid>{listings.results.slice(0, 8).map((listing) => <ListingCard key={listing.id} animal={listing} />)}</ListingGrid>
          )}
        </section>
      </div>
    </div>
  );
}
