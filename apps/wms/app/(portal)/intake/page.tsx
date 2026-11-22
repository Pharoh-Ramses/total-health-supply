import Link from "next/link";

import { requireWmsAccess } from "@/lib/require-wms-access";
import { readRecentIntake } from "@/lib/read-intake";

export const dynamic = "force-dynamic";

export default async function IntakeRequestsPage() {
  await requireWmsAccess();
  const result = await readRecentIntake();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">
          Website Inquiries
        </h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Recorded contact and pricing requests. A record is not an order, a
          reserved quantity, or an agreed price. Provider acceptance is not delivery.
        </p>
      </div>
      {!result.available ? (
        <p className="font-display text-sm text-ink-secondary">
          Intake recovery is not configured for this server.
        </p>
      ) : result.requests.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">No requests recorded.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {result.requests.map((request) => (
            <li key={request.receiptId}>
              <Link
                href={`/intake/${request.receiptId}`}
                className="flex flex-col gap-1 px-4 py-3 hover:bg-surface sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="font-display text-sm font-medium">{request.label}</span>
                <span className="font-display text-xs text-muted">
                  {request.kind} · {request.notice} · {request.receiptId}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
