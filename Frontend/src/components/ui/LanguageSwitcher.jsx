import { useTranslation } from "react-i18next";
import "./LanguageSwitcher.css";

// One button that names the language you can switch to, written in that language ("中文" on the
// English site, "EN" on the Chinese one). Two stacked words with a rule between them read as a label,
// not a control, and were a small target on phones.
export default function LanguageSwitcher() {
  const { i18n, t } = useTranslation();
  const next = i18n.resolvedLanguage === "zh" ? "en" : "zh";

  return (
    <button
      type="button"
      className="language-switcher"
      onClick={() => i18n.changeLanguage(next)}
      lang={next === "zh" ? "zh-Hant" : "en"}
      aria-label={next === "zh" ? t("languageSwitch.toChinese") : t("languageSwitch.toEnglish")}
      title={next === "zh" ? t("language.traditionalChinese") : t("language.english")}
    >
      <svg className="ui-icon" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z" />
      </svg>
      <span>{next === "zh" ? t("languageSwitch.shortChinese") : t("languageSwitch.shortEnglish")}</span>
    </button>
  );
}
