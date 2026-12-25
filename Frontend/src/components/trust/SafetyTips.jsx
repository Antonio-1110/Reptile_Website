import './SafetyTips.css';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useDialogFocus from '../../hooks/useDialogFocus';

const TIPS = ['meet', 'check', 'transfer', 'records', 'papers', 'report'];

// Short advice for buying and handing over animals between strangers, in a small box that opens over the
// page, so reading it moves nothing. Most marketplace scams in Taiwan's reptile groups start with "pay a
// deposit by bank transfer first", so that tip matters most; the rest are the habits careful keepers
// already have.
export default function SafetyTips() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  // The button is inside rootRef, so pressing it again closes the box through its own click.
  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => !rootRef.current?.contains(event.target) && setOpen(false);
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <div ref={rootRef} className="safety-tips">
      <button type="button" className="safety-tips-toggle" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className="safety-tips-mark" aria-hidden="true">i</span>
        {t('siteExtras.safety.title')}
      </button>
      {open && <TipsBox onClose={() => setOpen(false)} />}
    </div>
  );
}

function TipsBox({ onClose }) {
  const { t } = useTranslation();
  const boxRef = useRef(null);
  const titleId = useId();
  useDialogFocus(boxRef, onClose);

  return (
    <div ref={boxRef} className="safety-tips-box" role="dialog" aria-labelledby={titleId}>
      <div className="safety-tips-head">
        <strong id={titleId}>{t('siteExtras.safety.title')}</strong>
        <button type="button" className="safety-tips-close" aria-label={t('shareImage.close')} onClick={onClose}>×</button>
      </div>
      <ul>
        {TIPS.map((key) => <li key={key}>{t(`siteExtras.safety.tips.${key}`)}</li>)}
      </ul>
    </div>
  );
}
