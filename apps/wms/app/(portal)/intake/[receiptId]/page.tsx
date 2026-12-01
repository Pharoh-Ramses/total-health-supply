import { requireWmsAccess } from "@/lib/require-wms-access";
import { listStaff } from "@/lib/staff";
import { buildStaffDirectory } from "@/lib/staff-names";

import { SubmissionDetail } from "./submission-detail";

export default async function IntakeReceiptPage({
  params,
}: {
  params: Promise<{ receiptId: string }>;
}) {
  const actor = await requireWmsAccess();
  const [{ receiptId }, rows] = await Promise.all([params, listStaff(actor)]);
  const staff = buildStaffDirectory(rows, actor.userId);

  return <SubmissionDetail receiptId={receiptId} staff={staff} />;
}
