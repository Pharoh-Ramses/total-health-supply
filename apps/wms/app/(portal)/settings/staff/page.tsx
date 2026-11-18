import { BackLink } from "@/components/panels";
import { PageHeader } from "@/components/ui";
import { requireWmsAccess } from "@/lib/require-wms-access";
import { listStaff } from "@/lib/staff";

import { StaffDesk } from "./staff-desk";

export default async function StaffPage() {
  const actor = await requireWmsAccess();
  const rows = await listStaff(actor);
  return (
    <div className="space-y-8">
      <BackLink href="/settings">Settings</BackLink>
      <PageHeader title="Staff">
        Everyone here can sign in to the warehouse, review membership and price
        requests, and change orders and stock. Roles come later.
      </PageHeader>
      <StaffDesk rows={rows} />
    </div>
  );
}
