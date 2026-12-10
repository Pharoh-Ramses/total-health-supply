import { describe, expect, it } from "vitest";

import {
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
  parseStoredTheme,
  resolveTheme,
  shouldRenderThemeScript,
} from "@/components/theme-provider";

describe("ThemeProvider helpers", () => {
  it("parses valid stored themes and defaults unknown values to system", () => {
    expect(parseStoredTheme("light")).toBe("light");
    expect(parseStoredTheme("dark")).toBe("dark");
    expect(parseStoredTheme("system")).toBe("system");
    expect(parseStoredTheme(null)).toBe("system");
    expect(parseStoredTheme("sepia")).toBe("system");
  });

  it("resolves system theme from OS preference and preserves explicit themes", () => {
    expect(resolveTheme("system", "dark")).toBe("dark");
    expect(resolveTheme("system", "light")).toBe("light");
    expect(resolveTheme("dark", "light")).toBe("dark");
    expect(resolveTheme("light", "dark")).toBe("light");
  });

  it("emits the inline theme script on SSR and SSR hydration, but not pure client mounts", () => {
    expect(shouldRenderThemeScript(false, false)).toBe(true);
    expect(shouldRenderThemeScript(true, true)).toBe(true);
    expect(shouldRenderThemeScript(true, false)).toBe(false);
  });

  it("references the expected storage key in the init script", () => {
    expect(THEME_INIT_SCRIPT).toContain(JSON.stringify(THEME_STORAGE_KEY));
  });
});
