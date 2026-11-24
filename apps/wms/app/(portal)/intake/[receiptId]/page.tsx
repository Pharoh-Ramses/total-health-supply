import { requireWmsAccess } from "@/lib/require-wms-access";

import { SubmissionDetail } from "./submission-detail";

export default async function IntakeReceiptPage({
  params,
}: {
  params: Promise<{ receiptId: string }>;
}) {
  await requireWmsAccess();
  const { receiptId } = await params;

  return <SubmissionDetail receiptId={receiptId} />;
}
