import { auth, currentUser } from "@clerk/nextjs/server";
import type { ReactNode } from "react";

import { ConvexClientProvider } from "@/components/convex-provider";
import { StaffAccessDenied } from "@/components/staff-access-denied";
import { WmsShell } from "@/components/wms-shell";
import { isStaffAccessConfigured, isStaffUser } from "@/lib/auth/staff";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const [user, { sessionClaims }] = await Promise.all([
    currentUser(),
    auth(),
  ]);
  if (!isStaffUser(user, undefined, sessionClaims)) {
    return (
      <StaffAccessDenied
        surface="warehouse"
        configured={isStaffAccessConfigured()}
      />
    );
  }

  return (
    <WmsShell>
      <ConvexClientProvider>{children}</ConvexClientProvider>
    </WmsShell>
  );
}
