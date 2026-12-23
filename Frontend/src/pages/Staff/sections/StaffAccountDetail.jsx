import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { accountAction, getAccount } from '../../../api/staffApi';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { ListingSummary, ReasonAction, StaffState, When } from './StaffParts';

const PLANS = ['hobbyist', 'commercial', 'pro'];

// One account: what it has done, and the actions staff can take on it. Every action is logged.
export default function StaffAccountDetail() {
  const { t } = useTranslation();
  const { id } = useParams();
  const state = useStaffLoad(useCallback(() => getAccount(id), [id]));
  const [error, setError] = useState(null);
  const account = state.data;

  const act = (action, body) => runAction(() => accountAction(id, action, body), {
    onDone: () => { setError(null); state.reload(); },
    onError: setError,
  });

  return (
    <section aria-labelledby="staff-account-title">
      <p><Link to="/staff/accounts">{t('staff.accounts.back')}</Link></p>
      <StaffState state={state} />
      {account && (
        <>
          <h1 id="staff-account-title">
            {account.username}
            {!account.is_active && <span className="staff-tag is-danger">{t('staff.suspended')}</span>}
          </h1>
          <p className="staff-meta">
            {account.email} · {t('staff.accounts.joinedOn')} <When value={account.date_joined} />
            {account.last_login && <> · {t('staff.accounts.lastSeen')} <When value={account.last_login} /></>}
          </p>
          <p><Link to={`/sellers/${account.id}`}>{t('staff.accounts.publicProfile')}</Link></p>
          {account.suspended_at && (
            <p className="staff-callout">{t('staff.accounts.suspendedBecause', { reason: account.suspension_reason })}</p>
          )}
          <dl className="staff-stats">
            <div><dt>{t('staff.accounts.plan')}</dt><dd>{t(`staff.plans.${account.plan}`)}</dd></div>
            <div><dt>{t('staff.accounts.listings')}</dt><dd>{account.listing_count}</dd></div>
            <div><dt>{t('staff.accounts.reportsAgainst')}</dt><dd>{account.reports_against}</dd></div>
            <div><dt>{t('staff.accounts.reportsFiled')}</dt><dd>{account.reports_filed}</dd></div>
            <div><dt>{t('staff.accounts.inquiries')}</dt><dd>{account.inquiries_sent ?? '–'}</dd></div>
            <div><dt>{t('staff.accounts.reviews')}</dt><dd>{account.reviews} ({account.rating ?? '–'})</dd></div>
            <div><dt>{t('staff.accounts.strikes')}</dt><dd>{account.open_strikes}</dd></div>
            <div><dt>{t('staff.accounts.incidents')}</dt><dd>{account.incidents}</dd></div>
          </dl>

          {!account.is_staff && (
            <>
              <h2>{t('staff.accounts.actions')}</h2>
              <div className="staff-actions">
                {account.is_active
                  ? <ReasonAction label={t('staff.accounts.suspend')} requireReason danger onConfirm={(reason) => act('suspend', { reason })} />
                  : <ReasonAction label={t('staff.accounts.unsuspend')} onConfirm={(reason) => act('unsuspend', { reason })} />}
                <ReasonAction
                  label={account.verified_seller ? t('staff.accounts.unverify') : t('staff.accounts.verify')}
                  onConfirm={(reason) => act('verify', { verified: !account.verified_seller, reason })}
                />
                {account.open_strikes > 0 && <ReasonAction label={t('staff.accounts.clearStrikes')} onConfirm={(reason) => act('clear-strikes', { reason })} />}
              </div>
              <fieldset className="staff-plan">
                <legend>{t('staff.accounts.changePlan')}</legend>
                {PLANS.map((plan) => (
                  <button key={plan} type="button" className="staff-button" aria-pressed={account.plan === plan} disabled={account.plan === plan} onClick={() => act('plan', { plan })}>
                    {t(`staff.plans.${plan}`)}
                  </button>
                ))}
              </fieldset>
              {error && <p role="alert" className="staff-error">{errorText(t, error)}</p>}
            </>
          )}

          <h2>{t('staff.accounts.listingsHeading')}</h2>
          {account.listings.length === 0 ? <p className="staff-empty">{t('staff.accounts.noListings')}</p> : (
            <ul className="staff-cards">
              {account.listings.map((listing) => <li key={`${listing.type}-${listing.id}`} className="staff-card"><ListingSummary listing={listing} /></li>)}
            </ul>
          )}

          <h2>{t('staff.accounts.history')}</h2>
          {account.history.length === 0 ? <p className="staff-empty">{t('staff.accounts.noHistory')}</p> : (
            <ul className="staff-log">
              {account.history.map((item) => (
                <li key={item.id}><When value={item.created_at} /> · <strong>{item.actor}</strong> · {item.summary}{item.reason && <p className="staff-quote">{item.reason}</p>}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
