import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { answerBoardingRequest, getBoardingRequests } from '../../api/keeperToolsApi';
import ContactFacts from '../../components/keeping/ContactFacts';
import EmptyState from '../../components/ui/EmptyState';
import { StayDates } from './BoardingBits';
import { cityLabel } from './boarding';

const TONES = { pending: 'amber', accepted: 'moss', declined: 'clay', cancelled: 'clay' };

// Both sides of every boarding request: ones the keeper sent and ones sent to their offer.
export default function BoardingRequests() {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);

  useEffect(() => { getBoardingRequests().then(setRows).catch((caught) => { setError(caught.message); setRows([]); }); }, []);

  const answer = async (row, action) => {
    setBusy(row.id);
    setError('');
    try {
      const updated = await answerBoardingRequest(row.id, action);
      setRows((current) => current.map((item) => (item.id === row.id ? updated : item)));
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(null);
    }
  };

  if (rows === null) return <p className="tool-meta" role="status">{t('sellerTools.loading')}</p>;
  return (
    <div className="tool-stack">
      {error && <p className="tool-error" role="alert">{error}</p>}
      {rows.length === 0 ? (
        <EmptyState scene="tools" color="teal" title={t('boarding.noRequests')} actions={<Link className="empty-state-primary" to="/boarding">{t('boarding.findSitter')}</Link>}>
          {t('boarding.noRequestsHint')}
        </EmptyState>
      ) : (
        <ul className="tool-list">
          {rows.map((row) => {
            const asSitter = row.role === 'sitter';
            return (
              <li key={row.id} className="tool-card boarding-request">
                <div className="lost-found-badges">
                  <span className="tool-badge" data-tone={TONES[row.status]}>{t(`boarding.status.${row.status}`)}</span>
                  <span className="tool-badge">{asSitter ? t('boarding.toYou') : t('boarding.youAsked')}</span>
                </div>
                <h3>{asSitter ? t('boarding.fromOwner', { name: row.owner }) : <Link to={`/boarding/${row.offer}`}>{t('boarding.withSitter', { name: row.sitter })}</Link>}</h3>
                <div className="tool-meta"><StayDates start={row.startDate} end={row.endDate} /><span>{cityLabel(t, row.city)}</span></div>
                <p className="lost-found-text">{row.animals}</p>
                {row.message && <p className="lost-found-text tool-meta">{row.message}</p>}
                {row.contact && (
                  <>
                    <p className="tool-success">{t('boarding.contactShown')}</p>
                    <ContactFacts contact={row.contact} />
                  </>
                )}
                <div className="tool-actions">
                  {asSitter && row.status === 'pending' && (
                    <>
                      <button type="button" className="tool-primary" disabled={busy === row.id} onClick={() => answer(row, 'accept')}>{t('boarding.accept')}</button>
                      <button type="button" disabled={busy === row.id} onClick={() => answer(row, 'decline')}>{t('boarding.decline')}</button>
                    </>
                  )}
                  {!asSitter && ['pending', 'accepted'].includes(row.status) && (
                    <button type="button" disabled={busy === row.id} onClick={() => answer(row, 'cancel')}>{t('boarding.cancel')}</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
