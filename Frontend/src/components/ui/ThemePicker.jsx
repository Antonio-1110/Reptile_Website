import React from "react";
import { useTranslation } from "react-i18next";
import { THEMES } from "../../constants/themes";
import { readStoredTheme, saveTheme } from "../../theme/theme";
import "./ThemePicker.css";

// Lets a visitor pick the site's look. Every picker on the page follows a change made in another one.
export default function ThemePicker({ compact = false }) {
  const { t } = useTranslation();
  const [current, setCurrent] = React.useState(readStoredTheme);
  const name = React.useId();

  React.useEffect(() => {
    const follow = (event) => setCurrent(event.detail);
    window.addEventListener("reptilian:theme", follow);
    return () => window.removeEventListener("reptilian:theme", follow);
  }, []);

  return (
    <fieldset className={compact ? "theme-picker theme-picker--compact" : "theme-picker"}>
      <legend className="theme-picker-legend">{t("theme.legend")}</legend>
      <div className="theme-picker-options">
        {THEMES.map((theme) => (
          <label key={theme.id} className="theme-picker-option">
            <input
              type="radio"
              name={name}
              value={theme.id}
              checked={current === theme.id}
              onChange={() => setCurrent(saveTheme(theme.id))}
            />
            <span
              className="theme-picker-swatch"
              aria-hidden="true"
              style={{ "--swatch": theme.swatch, "--swatch-ink": theme.ink }}
            />
            <span className="theme-picker-name">{t(`theme.names.${theme.id}`)}</span>
          </label>
        ))}
      </div>
      {!compact && <p className="theme-picker-hint">{t("theme.hint")}</p>}
    </fieldset>
  );
}
