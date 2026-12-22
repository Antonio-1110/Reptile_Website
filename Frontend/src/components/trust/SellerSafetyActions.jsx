import './SellerSafetyActions.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMe, isLoggedIn } from '../../api/authApi';
import { blockAccount, getBlocks, reportSeller, unblockAccount } from '../../api/trustApi';
import { errorText, toErrorState } from '../../utils/errorState';
import ReportDialog from './ReportDialog';

// "Report" and "Block" on a seller's page. Blocking hides their listings from you and stops them
// contacting you (and you them); the server enforces it, this only offers the switch.
export default function SellerSafetyActions({ sellerId, sellerName }) {
  const { t } = useTranslation();
  const [me, setMe] = useState(null);
  const [block, setBlock] = useState(null);
  const [reporting, setReporting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const signedIn = isLoggedIn();

  useEffect(() => {
    if (!signedIn) return undefined;
    let active = true;
    Promise.all([getMe(), getBlocks()])
      .then(([account, blocks]) => {
        if (!active) return;
        setMe(account);
        setBlock(blocks.find((item) => item.blocked === sellerId) || null);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [signedIn, sellerId]);

  if (!signedIn || !me || me.id === sellerId) return null;

  const toggleBlock = async () => {
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      if (block) {
        await unblockAccount(block.id);
        setBlock(null);
        setMessage(t('sellerSafety.unblocked', { name: sellerName }));
      } else {
        setBlock(await blockAccount(sellerId));
        setMessage(t('sellerSafety.blocked', { name: sellerName }));
      }
    } catch (caught) {
      setError(toErrorState(caught, 'sellerSafety.error'));
    } finally {
      setBusy(false);
    }
  };

  const submitReport = async (report) => {
    const result = await reportSeller(sellerId, report);
    setReporting(false);
    setMessage(result.detail);
  };

  return (
    <div className="seller-safety">
      <button type="button" className="seller-safety-button" onClick={() => setReporting(true)}>{t('sellerSafety.report')}</button>
      <button type="button" className="seller-safety-button" onClick={toggleBlock} disabled={busy} aria-pressed={Boolean(block)}>
        {block ? t('sellerSafety.unblock') : t('sellerSafety.block')}
      </button>
      {block && <p className="seller-safety-note">{t('sellerSafety.blockedNote')}</p>}
      {message && <p role="status" className="seller-safety-note">{message}</p>}
      {error && <p role="alert" className="seller-safety-error">{errorText(t, error)}</p>}
      {reporting && (
        <ReportDialog title={t('reportDialog.sellerTitle', { name: sellerName })} onSubmit={submitReport} onClose={() => setReporting(false)} />
      )}
    </div>
  );
}
