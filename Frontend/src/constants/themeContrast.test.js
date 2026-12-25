import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { cwd } from "node:process"
import { describe, expect, it } from "vitest"

const css = ["src/index.css", "src/components/art/tones.css"]
  .map((file) => readFileSync(resolve(cwd(), file), "utf8"))
  .join("\n")

/** Every hex token a look sets, from all of its rule blocks. */
function tokensOf(theme) {
  const tokens = {}
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selector.includes(`[data-theme="${theme}"]`)) continue
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)) tokens[name] = value
  }
  return tokens
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a, b) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

describe.each(["kraft", "soft", "stone", "slate"])("the %s look", (theme) => {
  const tokens = tokensOf(theme)

  it("keeps text readable on the page and on cards", () => {
    for (const text of ["color-text", "color-text-muted", "color-text-subtle", "color-accent"]) {
      for (const background of ["color-page", "color-surface"]) {
        expect(contrast(tokens[text], tokens[background]), `${text} on ${background}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    expect(contrast(tokens["color-on-accent"], tokens["color-accent"])).toBeGreaterThanOrEqual(4.5)
  })

  it("keeps the header readable", () => {
    for (const text of ["color-text", "color-text-muted", "color-accent-strong", "color-logo"]) {
      expect(contrast(tokens[text], tokens["color-header"]), text).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(["moss", "amber", "clay", "teal", "plum"])("keeps text readable on the %s tint", (tone) => {
    expect(contrast(tokens[`tone-${tone}-ink`], tokens[`tone-${tone}-bg`])).toBeGreaterThanOrEqual(4.5)
  })
})
