import "./ShareToLineButton.css";
import { useTranslation } from "react-i18next";
import { buildLineShareText, lineShareHref } from "../../utils/lineShare";

// One tap opens LINE with a post about the listing that links back here. `listing` needs id, category
// ("live_animal" or "equipment"), title, price and location (a location key).
export default function ShareToLineButton({ listing, className = "" }) {
  const { t, i18n } = useTranslation();
  const href = lineShareHref(buildLineShareText(t, i18n.language, listing));
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`share-line-button ${className}`.trim()}>
      <span className="share-line-mark" aria-hidden="true">LINE</span>
      <span>{t("lineShare.button")}</span>
    </a>
  );
}
