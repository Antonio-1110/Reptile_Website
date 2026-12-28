import '../Tools/ToolPage.css';
import '../LostFound/LostFound.css';
import './Boarding.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { askForBoarding, getBoardingOffer, reportBoardingOffer } from '../../api/keeperToolsApi';
import { todayIso } from '../../api/passportsApi';
import ReportDialog from '../../components/trust/ReportDialog';
import BackLink from '../../components/ui/BackLink';
import EmptyState from '../../components/ui/EmptyState';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';
import { GroupBadges } from './BoardingBits';
import { cityLabel, nightsBetween } from './boarding';

function RequestForm({ offer }) {
  const { t } = useTranslation();
  const [values, setValues] = useState({ animals: '', startDate: todayIso(), endDate: todayIso(), message: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const set = (name) => (event) => setValues((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!values.animals.trim()) {
      setError(t('boarding.animalsRequired'));
      return;
    }
    setSending(true);
    setError('');
    try {
      await askForBoarding(offer.id, values);
      setSent(true);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <section className="tool-card">
        <p className="tool-success" role="status">{t('boarding.requestSent')}</p>
        <div className="tool-actions"><Link className="tool-primary" to="/boarding?tab=requests">{t('boarding.seeRequests')}</Link></div>
      </section>
    );
  }

  const nights = nightsBetween(values.startDate, values.endDate);
  return (
    <form className="tool-card tool-form" onSubmit={submit} noValidate>
      <h2>{t('boarding.requestTitle')}</h2>
      <label>
        {t('boarding.animals')}
        <input value={values.animals} maxLength={200} onChange={set('animals')} placeholder={t('boarding.animalsPlaceholder')} />
      </label>
      <div className="tool-form-row">
        <label>
          {t('boarding.startDate')}
          <input type="date" min={todayIso()} value={values.startDate} onChange={set('startDate')} />
        </label>
        <label>
          {t('boarding.endDate')}
          <input type="date" min={values.startDate} value={values.endDate} onChange={set('endDate')} />
        </label>
      </div>
      <p className="tool-meta">{t('boarding.nights', { count: nights })}</p>
      <label>
        {t('boarding.message')}
        <textarea rows={4} maxLength={1000} value={values.message} onChange={set('message')} placeholder={t('boarding.messagePlaceholder')} />
      </label>
      <p className="tool-meta">{t('boarding.requestPrivacy')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      <div className="tool-actions">
        <button type="submit" className="tool-primary" disabled={sending}>{sending ? t('passports.saving') : t('boarding.sendRequest')}</button>
      </div>
    </form>
  );
}

export default function BoardingOfferPage({ offerId }) {
  const { t } = useTranslation();
  const location = useLocation();
  const signedIn = isLoggedIn();
  const [offer, setOffer] = useState(null);
  const [error, setError] = useState(null);
  const [reporting, setReporting] = useState(false);
  const [reportMessage, setReportMessage] = useState('');
  usePageMeta(offer ? t('boarding.offerTitle', { name: offer.sitter }) : t('boarding.title'), offer?.description);

  useEffect(() => {
    setOffer(null);
    setError(null);
    getBoardingOffer(offerId).then(setOffer).catch((caught) => setError(toErrorState(caught, 'boarding.loadError')));
  }, [offerId]);

  const submitReport = async (report) => {
    const result = await reportBoardingOffer(offer.id, report);
    setReporting(false);
    setReportMessage(result.detail);
  };

  if (error) {
    return (
      <div className="tool-page"><div className="tool-page-inner">
        <BackLink to="/boarding">{t('boarding.back')}</BackLink>
        <EmptyState tone="error" title={errorText(t, error)} actions={<Link className="empty-state-primary" to="/boarding">{t('boarding.back')}</Link>} />
      </div></div>
    );
  }
  if (!offer) return <div className="tool-page"><div className="tool-page-inner"><p className="tool-meta" role="status">{t('sellerTools.loading')}</p></div></div>;

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <BackLink to="/boarding">{t('boarding.back')}</BackLink>
        <div className="tool-split">
          <article className="tool-card tool-stack" data-tone="teal">
            <h1 className="boarding-title">{t('boarding.offerTitle', { name: offer.sitter })}</h1>
            {!offer.isActive && <p className="tool-badge" data-tone="clay">{t('boarding.paused')}</p>}
            <GroupBadges groups={offer.animalGroups} />
            <dl className="tool-facts">
              <div><dt>{t('lostFound.where')}</dt><dd>{cityLabel(t, offer.city, offer.area)}</dd></div>
              <div><dt>{t('boarding.careAtLabel')}</dt><dd>{t(`boarding.careAt.${offer.careAt}`)}</dd></div>
              <div><dt>{t('boarding.maxAnimals')}</dt><dd>{offer.maxAnimals}</dd></div>
              {offer.priceNote && <div><dt>{t('boarding.priceNote')}</dt><dd>{offer.priceNote}</dd></div>}
              <div><dt>{t('boarding.staysLabel')}</dt><dd>{offer.stays}</dd></div>
            </dl>
            {offer.description && <p className="lost-found-text">{offer.description}</p>}
            <p><Link to={`/sellers/${offer.sitterId}`}>{t('boarding.sitterProfile')}</Link></p>
          </article>
          <aside className="tool-stack">
            {offer.isMine ? (
              <section className="tool-card">
                <p>{t('boarding.yourOffer')}</p>
                <div className="tool-actions"><Link className="tool-primary" to="/boarding?tab=offer">{t('boarding.editOffer')}</Link></div>
              </section>
            ) : offer.isActive && (signedIn ? <RequestForm offer={offer} /> : (
              <section className="tool-card">
                <h2>{t('boarding.requestTitle')}</h2>
                <p className="tool-meta">{t('boarding.requestPrivacy')}</p>
                <div className="tool-actions"><Link className="tool-primary" to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('boarding.signIn')}</Link></div>
              </section>
            ))}
            <section className="tool-card tool-tint" data-tone="amber">
              <h2>{t('boarding.safetyTitle')}</h2>
              <ul className="lost-found-tips">
                {['safety1', 'safety2', 'safety3'].map((tip) => <li key={tip}>{t(`boarding.safety.${tip}`)}</li>)}
              </ul>
            </section>
            {!offer.isMine && signedIn && (
              <div className="tool-actions"><button type="button" onClick={() => setReporting(true)}>{t('boarding.report')}</button></div>
            )}
            {reportMessage && <p className="tool-success" role="status">{reportMessage}</p>}
          </aside>
        </div>
        {reporting && <ReportDialog title={t('boarding.reportTitle', { name: offer.sitter })} onSubmit={submitReport} onClose={() => setReporting(false)} />}
      </div>
    </div>
  );
}
