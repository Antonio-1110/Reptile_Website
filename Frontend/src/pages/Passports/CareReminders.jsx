import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setPassportReminders } from '../../api/keeperToolsApi';
import { formatDate } from '../../utils/auctionFormat';

const FEED_CHOICES = [3, 5, 7, 10, 14, 21, 30];
const WEIGH_CHOICES = [7, 14, 30, 60, 90];

const isoToDate = (iso) => {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
};

// The keeper's own rhythm for this animal. The site counts from the last logged meal or weighing and
// sends one alert a day at most, listing every animal due.
export default function CareReminders({ passport, onSaved }) {
  const { t, i18n } = useTranslation();
  const [feed, setFeed] = useState(passport.feed_every_days ?? '');
  const [weigh, setWeigh] = useState(passport.weigh_every_days ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const updated = await setPassportReminders(passport.code, { feedEveryDays: Number(feed) || null, weighEveryDays: Number(weigh) || null });
      onSaved(updated);
      setMessage({ ok: true, text: t('careReminders.saved') });
    } catch (caught) {
      setMessage({ ok: false, text: caught.message });
    } finally {
      setSaving(false);
    }
  };

  const due = (iso) => iso && formatDate(isoToDate(iso), i18n.resolvedLanguage);
  const choice = (days) => <option key={days} value={days}>{t('careReminders.everyDays', { count: days })}</option>;

  return (
    <section className="tool-card passport-no-print" aria-labelledby="passport-reminders">
      <h2 id="passport-reminders">{t('careReminders.title')}</h2>
      <p>{t('careReminders.hint')}</p>
      {(passport.feed_due || passport.weigh_due) && (
        <dl className="tool-facts">
          {passport.feed_due && <div><dt>{t('careReminders.nextFeed')}</dt><dd>{due(passport.feed_due)}</dd></div>}
          {passport.weigh_due && <div><dt>{t('careReminders.nextWeigh')}</dt><dd>{due(passport.weigh_due)}</dd></div>}
        </dl>
      )}
      <form className="tool-form" onSubmit={save} noValidate>
        <div className="tool-form-row">
          <label>
            {t('careReminders.feed')}
            <select value={feed} onChange={(event) => setFeed(event.target.value)}>
              <option value="">{t('careReminders.off')}</option>
              {FEED_CHOICES.map(choice)}
            </select>
          </label>
          <label>
            {t('careReminders.weigh')}
            <select value={weigh} onChange={(event) => setWeigh(event.target.value)}>
              <option value="">{t('careReminders.off')}</option>
              {WEIGH_CHOICES.map(choice)}
            </select>
          </label>
        </div>
        {message && <p className={message.ok ? 'tool-success' : 'tool-error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
        <div className="tool-actions">
          <button type="submit" disabled={saving}>{saving ? t('passports.saving') : t('careReminders.save')}</button>
        </div>
      </form>
    </section>
  );
}
