import "./PhoneVerificationSection.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { sendPhoneCode, verifyPhoneCode } from "../../api/phoneApi";

// Settings section for verifying a phone by text-message code (bidding in direct auctions needs one),
// and the account's strikes for unpaid auction wins. It sits inside the settings page's <form>, so its
// buttons are type="button" and Enter runs its own step rather than saving the whole profile.
export default function PhoneVerificationSection({ profile, onVerified }) {
  const { t } = useTranslation();
  const [number, setNumber] = useState(profile.phone_number || "");
  const [sent, setSent] = useState(null); // { phoneNumber, expiresInMinutes } once a code is on its way
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const codeRef = useRef(null);

  useEffect(() => {
    if (sent) codeRef.current?.focus();
  }, [sent]);

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (requestError) {
      setError(Object.values(requestError.fields || {}).flat()[0] || requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const send = () => run(async () => {
    setSent(await sendPhoneCode(number));
    setCode("");
  });

  const verify = () => run(async () => {
    const updated = await verifyPhoneCode(code);
    setSent(null);
    setDone(t("directAuctions.phone.verifiedToast"));
    onVerified(updated);
  });

  const onEnter = (action) => (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (!busy) action();
  };

  const strikes = profile.bidding_strikes || 0;

  return (
    <section className="account-settings-section tool-card" id="phone">
      <h2 className="account-settings-section-title">{t("directAuctions.phone.sectionTitle")}</h2>
      <p className="account-settings-plan-limits">{t("directAuctions.phone.intro")}</p>

      {profile.phone_verified ? (
        <>
          <p className="phone-verify-done">✓ {t("directAuctions.phone.verified", { phone: profile.phone_number })}</p>
          <p className="account-settings-plan-limits">{t("directAuctions.phone.changeHint")}</p>
        </>
      ) : (
        <div className="phone-verify-steps">
          <label className="account-settings-field">
            {t("directAuctions.phone.numberLabel")}
            <span className="phone-verify-row">
              <input
                className="account-settings-input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0912-345-678"
                maxLength={20}
                value={number}
                onChange={(event) => setNumber(event.target.value)}
                onKeyDown={onEnter(send)}
              />
              <button type="button" className="phone-verify-button" disabled={busy || !number.trim()} onClick={send}>
                {busy && !sent ? t("directAuctions.phone.sending") : sent ? t("directAuctions.phone.resend") : t("directAuctions.phone.sendCode")}
              </button>
            </span>
          </label>

          {sent && (
            <>
              <p className="account-settings-plan-limits" role="status">
                {t("directAuctions.phone.codeSent", { phone: sent.phoneNumber, minutes: sent.expiresInMinutes })}
              </p>
              <label className="account-settings-field">
                {t("directAuctions.phone.codeLabel")}
                <span className="phone-verify-row">
                  <input
                    ref={codeRef}
                    className="account-settings-input phone-verify-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                    onKeyDown={onEnter(verify)}
                  />
                  <button type="button" className="phone-verify-button" disabled={busy || code.length !== 6} onClick={verify}>
                    {busy ? t("directAuctions.phone.verifying") : t("directAuctions.phone.verify")}
                  </button>
                </span>
              </label>
            </>
          )}
        </div>
      )}

      {error && <p role="alert" className="account-settings-field-error">{error}</p>}
      {done && <p className="account-settings-saved" role="status">{done}</p>}
      {strikes > 0 && (
        <p className="phone-verify-strikes">
          {t("directAuctions.strikes.settings", { count: strikes, limit: profile.bidding_strike_limit })}
        </p>
      )}
    </section>
  );
}
