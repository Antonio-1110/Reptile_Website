// The site's looks a visitor can pick from (colours in index.css under :root[data-theme]). The first is
// the default. `swatch` and `ink` are only for drawing the picker's preview chips.
export const THEMES = [
  { id: "kraft", swatch: "#e6d5b8", ink: "#3d3127" },
  { id: "soft", swatch: "#ebf0e9", ink: "#285d36" },
  { id: "stone", swatch: "#f2eee6", ink: "#703e2e" },
  { id: "slate", swatch: "#eaeff4", ink: "#284767" },
];

export const DEFAULT_THEME = THEMES[0].id;
