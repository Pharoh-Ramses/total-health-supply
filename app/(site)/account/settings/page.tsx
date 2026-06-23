import { UserProfile } from "@clerk/nextjs";
import type { Metadata } from "next";

import { AccountShell } from "@/components/account/account-shell";

export const metadata: Metadata = {
  title: "Profile & security",
};

export default function AccountSettingsPage() {
  return (
    <AccountShell
      title="Profile & security"
      description="Manage your sign-in details, password, and connected accounts."
    >
      <UserProfile />
    </AccountShell>
  );
}
