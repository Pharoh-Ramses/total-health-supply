import { relayInventory } from "@/lib/quickbooks";
import { requireWmsAccess } from "@/lib/require-wms-access";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const actor = await requireWmsAccess();
  return relayInventory(actor, request);
}
