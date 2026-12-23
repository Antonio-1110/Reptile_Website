import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import { priceText, formatHatchMonth } from './hatchFormat';

// The facts every view of a plan shows: species, stage, hatch month, price, place, line length.
export function HatchPlanMeta({ plan, showBreeder = true }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const price = priceText(t, plan, language);
  return (
    <div className="tool-meta">
      {plan.speciesName && <span>{getSpeciesLabel(t, plan.speciesName)}</span>}
      <span className="tool-badge">{t(`hatches.status.${plan.status}`)}</span>
      {plan.expectedHatch && <span>{t('hatches.expected', { date: formatHatchMonth(plan.expectedHatch, language) })}</span>}
      {price && <span>{price}</span>}
      <span>{getLocationLabel(t, getLocationKey(plan.location) || plan.location)}</span>
      {showBreeder && <Link to={`/sellers/${plan.breederId}`}>@{plan.breeder}</Link>}
      <span>
        {plan.maxSpots
          ? t('hatches.queueOf', { count: plan.queueCount, max: plan.maxSpots })
          : t('hatches.queue', { count: plan.queueCount })}
      </span>
    </div>
  );
}

export default function HatchPlanCard({ plan, showBreeder = true }) {
  const { t } = useTranslation();
  return (
    <li className="tool-card">
      <h3><Link to={`/hatches/${plan.id}`}>{plan.title}</Link></h3>
      <p className="hatch-parents">{t('hatches.parents', { female: `♀ ${plan.female}`, male: `♂ ${plan.male}` })}</p>
      <HatchPlanMeta plan={plan} showBreeder={showBreeder} />
      {plan.mySpot?.position && plan.mySpot.status !== 'removed' && (
        <p className="tool-success">
          {plan.mySpot.status === 'offered' ? t('hatches.join.offered') : t('hatches.yourPlace', { position: plan.mySpot.position })}
        </p>
      )}
    </li>
  );
}
