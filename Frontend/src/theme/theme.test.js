import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_THEME } from "../constants/themes";
import { applyTheme, readStoredTheme, saveTheme } from "./theme";

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("site themes", () => {
  it("defaults to kraft paper when nothing is saved", () => {
    expect(DEFAULT_THEME).toBe("kraft");
    expect(readStoredTheme()).toBe("kraft");
  });

  it("ignores a saved value that is not a theme", () => {
    window.localStorage.setItem("reptilian-theme", "neon");
    expect(readStoredTheme()).toBe(DEFAULT_THEME);
  });

  it("saves, applies and announces a choice", () => {
    const listener = vi.fn();
    window.addEventListener("reptilian:theme", listener);
    expect(saveTheme("slate")).toBe("slate");
    window.removeEventListener("reptilian:theme", listener);
    expect(document.documentElement.dataset.theme).toBe("slate");
    expect(readStoredTheme()).toBe("slate");
    expect(listener.mock.calls[0][0].detail).toBe("slate");
  });

  it("falls back to the default for an unknown theme", () => {
    expect(applyTheme("neon")).toBe(DEFAULT_THEME);
    expect(document.documentElement.dataset.theme).toBe(DEFAULT_THEME);
  });
});
