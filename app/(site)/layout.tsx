import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Bricolage_Grotesque, Literata } from "next/font/google";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";
import { getCart, getCartItemCount } from "@/lib/cart/store";
import { getPrimaryNav } from "@/lib/nav-data";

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

export const metadata: Metadata = {
  title: {
    default: "Total Health Supply — Medical Supplies",
    template: "%s · Total Health Supply",
  },
  description:
    "Search and order medical supplies for clinics and care facilities. Fast SKU lookup across 68,000+ products.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-icon.svg", type: "image/svg+xml" }],
  },
};

export default async function SiteLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [navItems, cart] = await Promise.all([getPrimaryNav(), getCart()]);
  const cartItemCount = getCartItemCount(cart);

  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${literata.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          <ClerkProvider>
            <SiteHeader items={navItems} cartItemCount={cartItemCount} />
            <main className="flex flex-1 flex-col">{children}</main>
            <SiteFooter />
          </ClerkProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
