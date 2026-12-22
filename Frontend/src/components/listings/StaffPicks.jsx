import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getListingsPage } from '../../api/listingsApi';
import ListingCard from './ListingCard';
import ListingGrid from './ListingGrid';

// Listings staff picked on the staff page. Nothing at all until there are some, and it never holds
// up the rest of the home page.
export default function StaffPicks() {
  const { t } = useTranslation();
  const [picks, setPicks] = useState([]);

  useEffect(() => {
    let active = true;
    getListingsPage({ staffPick: true })
      .then(({ results }) => active && setPicks(results.slice(0, 6)))
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (picks.length === 0) return null;
  return (
    <section className="home-featured home-staff-picks" aria-labelledby="home-staff-picks-heading">
      <div className="home-featured-inner">
        <div className="home-featured-heading">
          <div>
            <h2 id="home-staff-picks-heading">{t('staffPicks.heading')}</h2>
            <p>{t('staffPicks.intro')}</p>
          </div>
        </div>
        <ListingGrid variant="featured">
          {picks.map((animal) => <ListingCard key={animal.id} animal={animal} />)}
        </ListingGrid>
      </div>
    </section>
  );
}
