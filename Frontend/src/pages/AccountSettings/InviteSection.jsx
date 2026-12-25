import { useState } from "react";
import { useTranslation } from "react-i18next";

// "Invite a keeper": the user's own sign-up link. Joining through it records who invited whom (staff
// use it to see what grows the site); there is no reward attached yet, so the copy promises none.
export default function InviteSection({ profile }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  if (!profile.referral_code) return null;
  const link = `${window.location.origin}/signin?mode=register&ref=${profile.referral_code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="account-settings-section tool-card" id="invite">
      <h2 className="account-settings-section-title">{t("sellerTools.invite.title")}</h2>
      <p className="account-settings-plan-limits">{t("sellerTools.invite.lead")}</p>
      <div className="account-settings-field">
        <label htmlFor="invite-link">{t("sellerTools.invite.linkLabel")}</label>
        <div className="phone-verify-row">
          <input id="invite-link" className="account-settings-input" value={link} readOnly onFocus={(event) => event.target.select()} />
          <button type="button" className="phone-verify-button" onClick={copy}>{copied ? t("sellerTools.invite.copied") : t("sellerTools.invite.copy")}</button>
        </div>
      </div>
      <p className="account-settings-plan-limits" role="status">{t("sellerTools.invite.count", { count: profile.referral_count || 0 })}</p>
    </section>
  );
}
