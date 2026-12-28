import './ExplorePage.css';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import { visibleSections } from '../../components/layout/navLinks';
import useFeature from '../../hooks/useFeature';

// Every section of the site with a line on each: the phone's Explore tab, where wider screens have
// the header's category row.
export default function ExplorePage() {
  const { t } = useTranslation();
  const auctionsOn = useFeature('auctions');
  const sections = visibleSections((name) => name === 'auctions' && auctionsOn);

  return (
    <div className="tool-page">
      <div className="tool-page-inner explore-page">
        <PageHero title={t('navBar.explore.title')} lead={t('navBar.explore.lead')} scene="home" tone="moss" />
        {sections.map((section) => (
          <section key={section.key} aria-labelledby={`explore-${section.key}`}>
            <SectionHeading id={`explore-${section.key}`} title={t(`navBar.sections.${section.key}`)} />
            <ul className="explore-tiles">
              {section.links.map((link) => (
                <li key={link.key}>
                  <Link to={link.to} className="explore-tile">
                    <strong>{t(`navBar.links.${link.key}`)}</strong>
                    <span>{t(`navBar.descriptions.${link.key}`)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
