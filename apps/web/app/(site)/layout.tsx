import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Bricolage_Grotesque, Literata } from "next/font/google";

import { JsonLdScript } from "@/components/json-ld";
import { RxPricesProvider } from "@/components/rx-prices";
import { SavedProductsProvider } from "@/components/saved-products/saved-products-provider";
import { SiteFooter } from "@/components/site-footer";
import { SiteFooterFrame } from "@/components/site-footer-frame";
import { SiteHeader } from "@/components/site-header";
import { SkipToContent } from "@/components/skip-to-content";
import { ThemeProvider } from "@/components/theme-provider";
import { getCart, getCartItemCount } from "@/lib/cart/store";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { organizationJsonLd } from "@/lib/seo/json-ld";
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  SITE_KEYWORDS,
  SITE_NAME,
  defaultOpenGraph,
  defaultTwitter,
} from "@/lib/seo/metadata";
import { shopAssetUrl } from "@/lib/seo/asset-path";
import { getSiteUrl } from "@/lib/seo/site";
import { readSiteIndexing } from "@ths/site-routing";

import "../globals.css";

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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#142027" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: SITE_DEFAULT_TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: getSiteUrl() }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  keywords: SITE_KEYWORDS,
  category: "shopping",
  referrer: "origin-when-cross-origin",
  openGraph: defaultOpenGraph(),
  twitter: defaultTwitter(),
  manifest: shopAssetUrl("/site.webmanifest"),
  icons: {
    icon: [
      {
        url: shopAssetUrl("/favicon-16x16.png"),
        sizes: "16x16",
        type: "image/png",
      },
      {
        url: shopAssetUrl("/favicon-32x32.png"),
        sizes: "32x32",
        type: "image/png",
      },
    ],
    apple: [
      {
        url: shopAssetUrl("/apple-touch-icon.png"),
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  ...(readSiteIndexing(process.env) === "private"
    ? { robots: { index: false, follow: false, nocache: true } }
    : {}),
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
};

export default async function SiteLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cart = await getCart();
  const cartItemCount = getCartItemCount(cart);

  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${literata.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        <JsonLdScript data={organizationJsonLd()} />
        <ThemeProvider>
          <ClerkProvider appearance={clerkAppearance}>
            <SavedProductsProvider>
              <RxPricesProvider>
                <SkipToContent />
                <SiteHeader cartItemCount={cartItemCount} />
                <main id="main-content" className="flex flex-1 flex-col">
                  {children}
                </main>
                <SiteFooterFrame>
                  <SiteFooter />
                </SiteFooterFrame>
              </RxPricesProvider>
            </SavedProductsProvider>
          </ClerkProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
