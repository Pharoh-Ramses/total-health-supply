import { checkConnection } from "@/lib/quickbooks";
import { requireWmsAccess } from "@/lib/require-wms-access";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const actor = await requireWmsAccess();
  return checkConnection(actor, request);
}
