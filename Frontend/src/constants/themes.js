// The site's looks a visitor can pick from (colours in index.css under :root[data-theme]). The first is
// the default. `swatch` and `ink` are only for drawing the picker's preview chips.
export const THEMES = [
  { id: "kraft", swatch: "#e6d5b8", ink: "#3d3127" },
  { id: "soft", swatch: "#ffffff", ink: "#15803d" },
  { id: "stone", swatch: "#fafaf9", ink: "#292524" },
  { id: "slate", swatch: "#f8fafc", ink: "#166534" },
];

export const DEFAULT_THEME = THEMES[0].id;
