import "./CompareButton.css";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import useCompareList from "../../hooks/useCompareList";
import { COMPARE_LIMIT, toggleCompare } from "../../utils/compareList";

// "Compare": adds an animal to the side-by-side comparison (up to COMPARE_LIMIT), with a link to it.
export default function CompareButton({ listingId, className = "" }) {
  const { t } = useTranslation();
  const ids = useCompareList();
  const [full, setFull] = useState(false);
  const added = ids.includes(listingId);

  const toggle = () => setFull(!toggleCompare(listingId));

  return (
    <div className={`compare-button-wrap ${className}`.trim()}>
      <button type="button" className={`compare-button${added ? " is-added" : ""}`} aria-pressed={added} onClick={toggle}>
        {added ? t("compare.added") : t("compare.add")}
      </button>
      {ids.length > 0 && <Link to="/compare" className="compare-button-link">{t("compare.open", { count: ids.length })}</Link>}
      {full && !added && <p role="alert" className="compare-button-full">{t("compare.full", { count: COMPARE_LIMIT })}</p>}
    </div>
  );
}
