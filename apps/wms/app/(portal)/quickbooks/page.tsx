import type { Outcome } from "@ths/backend/qbo-protocol";
import Link from "next/link";

import { readConnection } from "@/lib/quickbooks";
import { blocksActions, connectionText, problemKey, problemText } from "@/lib/quickbooks-copy";
import { requireWmsAccess } from "@/lib/require-wms-access";

const buttonClass =
  "h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover";

const NOTICE: Record<Outcome, string> = {
  connected: "QuickBooks is connected.",
  connected_unverified: "The company was saved, but the company check did not finish. Press Check again.",
  declined: "Intuit did not grant access.",
  invalid_scope: "Intuit rejected the requested access.",
  state_invalid: "That connection attempt is no longer valid. Press Connect again.",
  state_expired: "That connection attempt expired. Press Connect again.",
  malformed_callback: "Intuit sent a response this app could not use. Press Connect again.",
  code_rejected: "Intuit rejected the authorization code. Press Connect again.",
  client_rejected: "Intuit rejected the app credentials. Check the Intuit app settings.",
  provider_unavailable: "Intuit did not answer. Press Connect again in a moment.",
  check_ok: "The company check succeeded.",
  check_unavailable: "Intuit did not answer the company check. The connection was kept.",
  check_refused: "Intuit refused the company check. The connection was kept.",
  reconnect_required: "This connection needs a new authorization.",
  not_connected: "No QuickBooks company is connected.",
  environment_changed: "The configured Intuit environment does not match the saved connection. Nothing was changed.",
  not_configured: "QuickBooks is not configured on this server.",
  redirect_mismatch: "The redirect address does not match this site. The connection was not started.",
  bridge_unavailable: "The QuickBooks service did not answer.",
};

export default async function QuickBooksPage({
  searchParams,
}: {
  searchParams: Promise<{ outcome?: string | string[] }>;
}) {
  const actor = await requireWmsAccess();
  const params = await searchParams;
  const view = await readConnection(actor, params.outcome);
  const blocked = blocksActions(view.problems);
  const environmentDiffers = view.problems.some((problem) => problem.kind === "connection_environment_differs");
  const showCheck =
    !blocked &&
    !environmentDiffers &&
    (view.connection.kind === "connected" ||
      (view.connection.kind === "reconnect_required" && view.connection.canRetry));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">QuickBooks</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Connect one QuickBooks company, confirm its name, and compare its inventory with actual on-hand. Nothing here
          changes stock or accounting records.
        </p>
      </div>
      {view.notice ? (
        <p className="max-w-2xl rounded-lg border border-border bg-surface p-4 text-sm" role="status">
          {NOTICE[view.notice]}
        </p>
      ) : null}
      {view.problems.length > 0 ? (
        <ul className="max-w-2xl space-y-2 text-sm text-ink-secondary">
          {view.problems.map((problem) => (
            <li key={problemKey(problem)}>{problemText(problem)}</li>
          ))}
        </ul>
      ) : null}
      <section className="max-w-2xl rounded-lg border border-border p-5">
        <h2 className="font-display text-lg font-semibold">Connection</h2>
        <p className="mt-2 text-sm text-ink-secondary">{connectionText(view.connection)}</p>
        {view.environment ? (
          <p className="mt-2 font-display text-sm text-muted">
            Configured environment: {view.environment.value}
            {view.environment.isDefault ? ", the default" : ""}
          </p>
        ) : null}
        {view.redirectUri ? (
          <p className="mt-2 font-display text-sm text-muted">
            Redirect URI to register with Intuit: <span className="text-ink">{view.redirectUri}</span>
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3">
          {blocked ? null : (
            <form action="/api/quickbooks/connect" method="post">
              <button className={buttonClass} type="submit">
                Connect
              </button>
            </form>
          )}
          {showCheck ? (
            <form action="/api/quickbooks/check" method="post">
              <button className={buttonClass} type="submit">
                Check
              </button>
            </form>
          ) : null}
        </div>
      </section>
      <section className="max-w-2xl rounded-lg border border-border p-5">
        <h2 className="font-display text-lg font-semibold">Inventory</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          Read every item in the connected company and compare QuickBooks on-hand with actual on-hand here. Nothing is
          imported, and neither side changes.
        </p>
        <Link href="/quickbooks/inventory" className={`${buttonClass} mt-4 inline-flex items-center`}>
          Compare inventory
        </Link>
      </section>
    </div>
  );
}
