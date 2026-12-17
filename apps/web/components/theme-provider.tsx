"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

export type Theme = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "theme";
export const THEME_SCRIPT_ID = "ths-theme-init";
const COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)";

export const THEME_INIT_SCRIPT = `(()=>{try{var r=document.documentElement,t=document.cookie.match(/(?:^|; *)ths-theme=(dark|light|system)(?:;|$)/)?.[1]||localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})||"system",d=window.matchMedia(${JSON.stringify(COLOR_SCHEME_QUERY)}).matches,v=t==="system"?(d?"dark":"light"):t;if(v==="light"||v==="dark"){r.classList.remove("light","dark");r.classList.add(v);r.style.colorScheme=v;}}catch(e){}})();`;

export function parseStoredTheme(value: string | null | undefined): Theme {
  if (value === "light" || value === "dark" || value === "system") {
    return value;
  }
  return "system";
}

export function resolveTheme(
  theme: Theme,
  systemTheme: ResolvedTheme,
): ResolvedTheme {
  return theme === "system" ? systemTheme : theme;
}

/**
 * Only emit the inline anti-FOUC script during SSR or when hydrating an SSR
 * document that already contains it. Skipping it on pure client mounts (such as
 * Next.js 404 fallback renders) avoids React 19's client-rendered <script> error.
 */
export function shouldRenderThemeScript(
  hasWindow: boolean,
  hasExistingScript: boolean,
): boolean {
  return !hasWindow || hasExistingScript;
}

type ThemeContextValue = {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: Theme) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  resolvedTheme: "light",
  setTheme: () => {},
});

const themeListeners = new Set<() => void>();

function notifyThemeListeners() {
  for (const listener of themeListeners) listener();
}

function subscribeStoredTheme(onChange: () => void): () => void {
  themeListeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) {
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    themeListeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function readStoredTheme(): Theme {
  try {
    const shared = document.cookie.match(/(?:^|; *)ths-theme=(dark|light|system)(?:;|$)/)?.[1];
    return parseStoredTheme(shared ?? window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

function subscribeSystemTheme(onChange: () => void): () => void {
  const media = window.matchMedia(COLOR_SCHEME_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function readSystemTheme(): ResolvedTheme {
  return window.matchMedia(COLOR_SCHEME_QUERY).matches ? "dark" : "light";
}

function applyDocumentTheme(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [renderScript] = useState(() =>
    shouldRenderThemeScript(
      typeof window !== "undefined",
      typeof document !== "undefined" &&
        document.getElementById(THEME_SCRIPT_ID) !== null,
    ),
  );

  const theme = useSyncExternalStore(
    subscribeStoredTheme,
    readStoredTheme,
    (): Theme => "system",
  );
  const systemTheme = useSyncExternalStore(
    subscribeSystemTheme,
    readSystemTheme,
    (): ResolvedTheme => "light",
  );
  const resolvedTheme = resolveTheme(theme, systemTheme);

  const setTheme = useCallback((next: Theme) => {
    try {
      document.cookie = `ths-theme=${next}; Path=/; SameSite=Lax; Max-Age=31536000`;
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
    notifyThemeListeners();
  }, []);

  useEffect(() => {
    applyDocumentTheme(resolvedTheme);
  }, [resolvedTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme],
  );

  return (
    <ThemeContext.Provider value={value}>
      {renderScript && (
        <script
          id={THEME_SCRIPT_ID}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
      )}
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
