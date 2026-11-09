import { completeConnection } from "@/lib/quickbooks";
import { requireWmsAccess } from "@/lib/require-wms-access";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const actor = await requireWmsAccess();
  return completeConnection(actor, request);
}
