import { ClerkProvider } from "@clerk/nextjs";
import { auth, currentUser } from "@clerk/nextjs/server";
import { Bricolage_Grotesque, Literata } from "next/font/google";
import type { ReactNode } from "react";

import { ConvexClientProvider } from "@/components/convex-provider";
import { ManageShell } from "@/components/manage-shell";
import { StaffAccessDenied } from "@/components/staff-access-denied";
import { ThemeProvider } from "@/components/theme-provider";
import { isStaffAccessConfigured, isStaffUser } from "@/lib/auth/staff";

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

export const dynamic = "force-dynamic";

export default async function ManageLayout({ children }: { children: ReactNode }) {
  const [user, { sessionClaims }] = await Promise.all([
    currentUser(),
    auth(),
  ]);
  const allowed = isStaffUser(user, undefined, sessionClaims);

  return (
    <html lang="en" className={`${bricolage.variable} ${literata.variable} h-full antialiased`}>
      <body className="min-h-full">
        <ThemeProvider>
          <ClerkProvider>
            {allowed ? (
              <ManageShell>
                <ConvexClientProvider>{children}</ConvexClientProvider>
              </ManageShell>
            ) : (
              <StaffAccessDenied
                surface="merchandising"
                configured={isStaffAccessConfigured()}
              />
            )}
          </ClerkProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
