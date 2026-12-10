import type { ReactNode } from "react";

import { StaffDirectoryProvider } from "@/components/staff-directory";
import { requireWmsAccess } from "@/lib/require-wms-access";
import { listStaff } from "@/lib/staff";
import { buildStaffDirectory } from "@/lib/staff-names";

/** A route layout that lets the client components under it name staff by user id. */
export default async function StaffNamesLayout({
  children,
}: {
  children: ReactNode;
}) {
  const actor = await requireWmsAccess();
  const staff = buildStaffDirectory(await listStaff(actor), actor.userId);
  return (
    <StaffDirectoryProvider staff={staff}>{children}</StaffDirectoryProvider>
  );
}
