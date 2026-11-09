import Link from "next/link";

import { readConnection } from "@/lib/quickbooks";
import { blocksActions, connectionText, problemKey, problemText } from "@/lib/quickbooks-copy";
import { requireWmsAccess } from "@/lib/require-wms-access";

import { InventoryComparison } from "./inventory-comparison";

export default async function QuickBooksInventoryPage() {
  const actor = await requireWmsAccess();
  const view = await readConnection(actor, undefined);
  const environmentDiffers = view.problems.some((problem) => problem.kind === "connection_environment_differs");
  const unavailableReason = blocksActions(view.problems)
    ? "Fix the settings listed above before reading inventory."
    : environmentDiffers
      ? "The saved connection belongs to another Intuit environment. Connect again on the QuickBooks page."
      : view.connection.kind === "reconnect_required"
        ? "The connection needs a new authorization. Use Connect or Check on the QuickBooks page."
        : view.connection.kind === "connected"
          ? null
          : "Connect a QuickBooks company on the QuickBooks page before reading its inventory.";
  const ready = unavailableReason === null;
  const sandbox = view.connection.kind !== "unknown" && view.connection.kind !== "not_connected" && view.connection.environment === "sandbox";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/quickbooks" className="font-display text-sm text-muted hover:text-primary">
          QuickBooks
        </Link>
        <h1 className="mt-1 font-display text-3xl font-semibold">Inventory comparison</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Compares the saved QuickBooks items with every WMS SKU and actual on-hand here. Update from QuickBooks reads the
          connected company again and saves it. Nothing here imports items, changes stock, or writes to QuickBooks.
        </p>
      </div>
      {view.problems.length > 0 ? (
        <ul className="max-w-2xl space-y-2 text-sm text-ink-secondary">
          {view.problems.map((problem) => (
            <li key={problemKey(problem)}>{problemText(problem)}</li>
          ))}
        </ul>
      ) : null}
      <InventoryComparison
        ready={ready}
        connection={connectionText(view.connection)}
        sandbox={sandbox}
        unavailableReason={unavailableReason}
      />
    </div>
  );
}
