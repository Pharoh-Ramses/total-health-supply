import { ClerkProvider } from "@clerk/nextjs";
import { Bricolage_Grotesque, Literata } from "next/font/google";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ConvexClientProvider } from "@/components/convex-provider";
import { ManageShell } from "@/components/manage-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getSiteUrl } from "@/lib/seo/site";

import "../globals.css";

export const metadata: Metadata = {
  ...buildPageMetadata({ title: "Merchandising", noIndex: true }),
  metadataBase: new URL(getSiteUrl()),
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
    <html
      lang="en"
      className={`${bricolage.variable} ${literata.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        <ThemeProvider>
          <ClerkProvider appearance={clerkAppearance}>
            <ManageShell>
              <ConvexClientProvider>{children}</ConvexClientProvider>
            </ManageShell>
          </ClerkProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
