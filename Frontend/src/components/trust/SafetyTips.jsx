import './SafetyTips.css';
import { useTranslation } from 'react-i18next';

const TIPS = ['meet', 'check', 'transfer', 'records', 'papers', 'report'];

// Short, folded advice for buying and handing over animals between strangers. Most marketplace
// scams in Taiwan's reptile groups start with "pay a deposit by bank transfer first", so that tip
// matters most; the rest are the habits careful keepers already have.
export default function SafetyTips({ open = false }) {
  const { t } = useTranslation();
  return (
    <details className="safety-tips" open={open}>
      <summary>{t('siteExtras.safety.title')}</summary>
      <ul>
        {TIPS.map((key) => <li key={key}>{t(`siteExtras.safety.tips.${key}`)}</li>)}
      </ul>
    </details>
  );
}
