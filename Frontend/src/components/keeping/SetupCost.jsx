import './SetupCost.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getKeepingProfile } from '../../api/keeperToolsApi';
import { formatMoney } from '../../utils/auctionFormat';

const money = (amount, language) => formatMoney(amount, 'TWD', language);
const range = (low, high, language) => (low === high ? money(low, language) : `${money(low, language)} – ${money(high, language)}`);

// What the whole first year costs, not just the animal: a first setup (each part links to used
// equipment of that kind) and a year of food. Staff keep the numbers per species; nothing shows for a
// species without them.
export default function SetupCost({ speciesId, animalPrice = null, className = '', headingLevel = 'h2' }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    let active = true;
    setProfile(null);
    if (speciesId) getKeepingProfile(speciesId).then((loaded) => active && setProfile(loaded)).catch(() => {});
    return () => { active = false; };
  }, [speciesId]);

  if (!profile) return null;
  const price = animalPrice != null && animalPrice !== '' ? Number(animalPrice) : null;
  const firstYearLow = (price || 0) + profile.setupLow + profile.foodPerYearLow;
  const firstYearHigh = (price || 0) + profile.setupHigh + profile.foodPerYearHigh;
  const Heading = headingLevel;

  return (
    <section className={`setup-cost ${className}`.trim()} aria-labelledby={`setup-cost-${speciesId}`}>
      <Heading id={`setup-cost-${speciesId}`}>{t('setupCost.title')}</Heading>
      <p className="setup-cost-lead">{t('setupCost.lead')}</p>
      <table className="setup-cost-table">
        <tbody>
          {price != null && (
            <tr>
              <th scope="row">{t('setupCost.animal')}</th>
              <td>{money(price, language)}</td>
            </tr>
          )}
          {profile.setupItems.map((item) => (
            <tr key={`${item.category}-${item.item}`}>
              <th scope="row">
                {item.item}
                <Link className="setup-cost-shop" to={`/marketplace?category=equipment&filters=${encodeURIComponent(`category=${item.category}`)}`}>
                  {t('setupCost.findUsed')}
                </Link>
              </th>
              <td>{range(item.costLow, item.costHigh, language)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">
              {t('setupCost.food')}
              <Link className="setup-cost-shop" to={`/marketplace?category=equipment&filters=${encodeURIComponent('category=feeders')}`}>
                {t('setupCost.findFeeders')}
              </Link>
            </th>
            <td>{range(profile.foodPerYearLow, profile.foodPerYearHigh, language)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t('setupCost.firstYear')}</th>
            <td>{range(firstYearLow, firstYearHigh, language)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="setup-cost-note">{t('setupCost.note')}</p>
    </section>
  );
}
