import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getBanner, getSwitches, saveBanner, setSwitch } from '../../../api/staffApi';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { StaffState } from './StaffParts';

// datetime-local wants local time without a zone; the API speaks ISO 8601.
const toLocalInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function BannerForm() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getBanner(), []));
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state.data) setForm({ ...state.data, ends_at: toLocalInput(state.data.ends_at) });
  }, [state.data]);

  const update = (field) => (event) => {
    setSaved(false);
    setForm((current) => ({ ...current, [field]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    await runAction(() => saveBanner({ ...form, ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null }), {
      onDone: () => { setError(null); setSaved(true); },
      onError: setError,
    });
    setBusy(false);
  };

  return (
    <section aria-labelledby="staff-banner-title" className="staff-card">
      <h2 id="staff-banner-title">{t('staff.settings.banner')}</h2>
      <p className="staff-intro">{t('staff.settings.bannerIntro')}</p>
      <StaffState state={state} />
      {form && (
        <form onSubmit={submit} className="staff-form">
          <label><span>{t('staff.settings.messageEn')}</span><textarea value={form.message_en} onChange={update('message_en')} maxLength={300} rows={2} /></label>
          <label><span>{t('staff.settings.messageZh')}</span><textarea value={form.message_zh} onChange={update('message_zh')} maxLength={300} rows={2} /></label>
          <label>
            <span>{t('staff.settings.level')}</span>
            <select value={form.level} onChange={update('level')}>
              <option value="info">{t('staff.settings.info')}</option>
              <option value="warning">{t('staff.settings.warning')}</option>
            </select>
          </label>
          <label><span>{t('staff.settings.endsAt')}</span><input type="datetime-local" value={form.ends_at} onChange={update('ends_at')} /></label>
          <label className="staff-check"><input type="checkbox" checked={form.active} onChange={update('active')} /><span>{t('staff.settings.showBanner')}</span></label>
          <div className="staff-actions"><button type="submit" className="staff-button is-primary" disabled={busy}>{t('staff.settings.save')}</button></div>
          {saved && <p role="status" className="staff-success">{t('staff.settings.saved')}</p>}
          {error && <p role="alert" className="staff-error">{errorText(t, error)}</p>}
        </form>
      )}
    </section>
  );
}

function SwitchList() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getSwitches(), []));
  const [error, setError] = useState(null);
  const rows = state.data || [];
  const flip = (item) => runAction(() => setSwitch(item.name, !item.enabled), {
    onDone: (updated) => { setError(null); state.setData(updated); },
    onError: setError,
  });
  return (
    <section aria-labelledby="staff-switches-title" className="staff-card">
      <h2 id="staff-switches-title">{t('staff.settings.switches')}</h2>
      <p className="staff-intro">{t('staff.settings.switchesIntro')}</p>
      <StaffState state={state} />
      <ul className="staff-switches">
        {rows.map((item) => (
          <li key={item.name}>
            <div>
              <strong>{t(`staff.settings.switchNames.${item.name}`, { defaultValue: item.name })}</strong>
              <p className="staff-meta">{item.description}</p>
            </div>
            <button type="button" role="switch" aria-checked={item.enabled} className={`staff-toggle${item.enabled ? ' is-on' : ''}`} onClick={() => flip(item)}>
              {item.enabled ? t('staff.settings.on') : t('staff.settings.off')}
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="staff-error">{errorText(t, error)}</p>}
    </section>
  );
}

export default function StaffSettings() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="staff-settings-title">
      <h1 id="staff-settings-title">{t('staff.sections.settings')}</h1>
      <BannerForm />
      <SwitchList />
    </section>
  );
}
