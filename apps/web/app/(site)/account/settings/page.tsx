import { UserProfile } from "@clerk/nextjs";
import type { Metadata } from "next";

import { AccountShell } from "@/components/account/account-shell";
import { accountProfileAppearance } from "@/lib/clerk-appearance";
import { getAccountPortal } from "@/lib/commerce/account";

export const metadata: Metadata = {
  title: "Profile & security",
};

export default async function AccountSettingsPage() {
  const portal = await getAccountPortal();
  return (
    <AccountShell
      title="Profile & security"
      company={portal.kind === "client" ? portal.client : undefined}
      description="Manage your sign-in details, password, and connected accounts."
    >
      <div className="min-w-0">
        <UserProfile routing="hash" appearance={accountProfileAppearance} />
      </div>
    </AccountShell>
  );
}
