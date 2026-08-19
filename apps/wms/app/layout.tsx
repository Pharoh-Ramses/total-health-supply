import type { Metadata } from "next";
import { Bricolage_Grotesque, Literata } from "next/font/google";
import type { ReactNode } from "react";

import { ConvexClientProvider } from "@/components/convex-provider";
import { WmsShell } from "@/components/wms-shell";

import "./globals.css";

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
  title: "THS WMS",
  description: "Warehouse inventory, SKUs, wholesale clients, and fulfillment.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${literata.variable} h-full antialiased`}>
      <body className="min-h-full">
        <ConvexClientProvider>
          <WmsShell>{children}</WmsShell>
        </ConvexClientProvider>
      </body>
    </html>
  );
}
