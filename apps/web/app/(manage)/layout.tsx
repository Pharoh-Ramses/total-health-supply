import { Bricolage_Grotesque, Literata } from "next/font/google";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ConvexClientProvider } from "@/components/convex-provider";
import { ManageShell } from "@/components/manage-shell";
import { ThemeProvider } from "@/components/theme-provider";

import "../globals.css";

export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  display: "swap",
});

const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
  display: "swap",
});

export default function ManageLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${literata.variable} h-full antialiased`}>
      <body className="min-h-full">
        <ThemeProvider>
          <ManageShell>
            <ConvexClientProvider>{children}</ConvexClientProvider>
          </ManageShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
