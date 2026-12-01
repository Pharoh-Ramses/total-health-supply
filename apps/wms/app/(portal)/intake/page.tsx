import { Suspense } from "react";

import { Empty } from "@/components/ui";
import { requireWmsAccess } from "@/lib/require-wms-access";
import { listStaff } from "@/lib/staff";
import { buildStaffDirectory } from "@/lib/staff-names";

import { SubmissionsInbox } from "./submissions-inbox";

export default async function FormSubmissionsPage() {
  const actor = await requireWmsAccess();
  const staff = buildStaffDirectory(await listStaff(actor), actor.userId);

  return (
    <Suspense fallback={<Empty>Loading submissions…</Empty>}>
      <SubmissionsInbox staff={staff} />
    </Suspense>
  );
}
