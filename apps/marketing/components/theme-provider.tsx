"use client";

import { useEffect } from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

function SharedPreference() {
  const { setTheme } = useTheme();
  useEffect(() => {
    const sync = () => {
      const theme = document.cookie.match(/(?:^|; *)ths-theme=(dark|light|system)(?:;|$)/)?.[1];
      if (theme) setTheme(theme);
    };
    sync();
    window.addEventListener("pageshow", sync);
    return () => window.removeEventListener("pageshow", sync);
  }, [setTheme]);
  return null;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem>
      <SharedPreference />
      {children}
    </NextThemesProvider>
  );
}
