import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import { SpeciesTile } from '../../components/art/ReptileArt';
import { speciesTone } from '../../components/art/speciesArt';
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

const STAGES = ['planned', 'laid', 'hatched'];

// How far along the clutch is: planned, laid, hatched. A closed waitlist shows only its badge.
export function HatchStages({ status }) {
  const { t } = useTranslation();
  const reached = STAGES.indexOf(status);
  if (reached < 0) return <span className="tool-badge">{t(`hatches.status.${status}`)}</span>;
  return (
    <ol className="hatch-stages">
      {STAGES.map((stage, index) => (
        <li key={stage} className={index <= reached ? 'is-reached' : ''} aria-current={index === reached ? 'step' : undefined}>
          {t(`hatches.status.${stage}`)}
        </li>
      ))}
    </ol>
  );
}

// The line for the clutch: how many spots are taken, drawn as a bar when the breeder set a limit.
export function HatchQueue({ plan }) {
  const { t } = useTranslation();
  const taken = plan.maxSpots ? Math.min(100, (plan.queueCount / plan.maxSpots) * 100) : 0;
  return (
    <div className="hatch-line">
      <span>
        {plan.maxSpots
          ? t('hatches.queueOf', { count: plan.queueCount, max: plan.maxSpots })
          : t('hatches.queue', { count: plan.queueCount })}
      </span>
      {plan.maxSpots > 0 && <span className="hatch-line-bar" aria-hidden="true"><span style={{ width: `${taken}%` }} /></span>}
    </div>
  );
}

export default function HatchPlanCard({ plan, showBreeder = true }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const price = priceText(t, plan, language);
  return (
    <li className="tool-card hatch-card">
      <div className="hatch-card-top" data-tone={speciesTone(plan.speciesName)}>
        <SpeciesTile name={plan.speciesName} />
        <div>
          {plan.speciesName && <span className="hatch-card-species">{getSpeciesLabel(t, plan.speciesName)}</span>}
          <h3><Link className="tool-card-link" to={`/hatches/${plan.id}`}>{plan.title}</Link></h3>
        </div>
      </div>
      <p className="hatch-pair">
        <span><span aria-hidden="true">♀</span> {plan.female}</span>
        <span className="hatch-pair-cross" aria-hidden="true">×</span>
        <span><span aria-hidden="true">♂</span> {plan.male}</span>
      </p>
      <HatchStages status={plan.status} />
      <div className="tool-meta">
        {plan.expectedHatch && <span>{t('hatches.expected', { date: formatHatchMonth(plan.expectedHatch, language) })}</span>}
        <span>{getLocationLabel(t, getLocationKey(plan.location) || plan.location)}</span>
        {showBreeder && <Link to={`/sellers/${plan.breederId}`}>@{plan.breeder}</Link>}
      </div>
      <div className="hatch-card-foot">
        {price && <p className="hatch-price">{price}</p>}
        <HatchQueue plan={plan} />
        {plan.mySpot?.position && plan.mySpot.status !== 'removed' && (
          <p className="tool-success">
            {plan.mySpot.status === 'offered' ? t('hatches.join.offered') : t('hatches.yourPlace', { position: plan.mySpot.position })}
          </p>
        )}
      </div>
    </li>
  );
}
