import '../Tools/ToolPage.css';
import './Hatches.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getHatchPlansPage } from '../../api/hatchesApi';
import SectionHeading from '../../components/ui/SectionHeading';
import HatchPlanCard from './HatchPlanCard';

// A breeder's open planned pairings on their public profile. Shows nothing when they have none, or if
// the list fails to load (the profile itself matters more).
export default function SellerHatchPlans({ sellerId }) {
  const { t } = useTranslation();
  const [plans, setPlans] = useState([]);

  useEffect(() => {
    let active = true;
    getHatchPlansPage({ breeder: sellerId })
      .then((payload) => active && setPlans(payload.results.filter((plan) => plan.status !== 'closed')))
      .catch(() => {});
    return () => { active = false; };
  }, [sellerId]);

  if (plans.length === 0) return null;
  return (
    <section className="seller-hatch-plans" aria-labelledby="seller-hatch-plans">
      <SectionHeading id="seller-hatch-plans" title={t('hatches.sellerHeading')} count={plans.length} />
      <ul className="tool-list">{plans.map((plan) => <HatchPlanCard key={plan.id} plan={plan} showBreeder={false} />)}</ul>
    </section>
  );
}
