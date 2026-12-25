import { DEFAULT_THEME, THEMES } from "../constants/themes";

const STORAGE_KEY = "reptilian-theme";

// Each theme's fonts are fetched only when that theme is shown, so a visitor downloads one set.
const FONT_LOADERS = {
  kraft: () => Promise.all([import("@fontsource-variable/dm-sans"), import("@fontsource-variable/newsreader")]),
  stone: () => Promise.all([import("@fontsource-variable/dm-sans"), import("@fontsource-variable/newsreader")]),
  soft: () => import("@fontsource-variable/inter"),
  slate: () =>
    Promise.all([
      import("@fontsource/ibm-plex-sans/400.css"),
      import("@fontsource/ibm-plex-sans/500.css"),
      import("@fontsource/ibm-plex-sans/600.css"),
      import("@fontsource/ibm-plex-sans/700.css"),
    ]),
};

export function isTheme(value) {
  return THEMES.some((theme) => theme.id === value);
}

export function readStoredTheme() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isTheme(stored) ? stored : DEFAULT_THEME;
  } catch {
    // Storage can be blocked (private modes, strict cookie settings): fall back to the default look.
    return DEFAULT_THEME;
  }
}

export function applyTheme(themeId) {
  const theme = isTheme(themeId) ? themeId : DEFAULT_THEME;
  const root = document.documentElement;
  root.dataset.theme = theme;
  FONT_LOADERS[theme]?.().catch(() => {});
  // Phone browsers tint their toolbar with theme-color; follow the header's colour.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const color = getComputedStyle(root).getPropertyValue("--theme-color").trim();
    if (color) meta.setAttribute("content", color);
  }
  return theme;
}

export function saveTheme(themeId) {
  const theme = applyTheme(themeId);
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Not saved, but the choice still applies for this visit.
  }
  window.dispatchEvent(new CustomEvent("reptilian:theme", { detail: theme }));
  return theme;
}
