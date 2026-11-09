import { INTUIT_KEY_NAMES } from "@ths/backend/qbo-protocol";

import type { QuickBooksView } from "@/lib/quickbooks";
import type { ConfigProblem } from "@/lib/quickbooks-config";

const BLOCKS_ACTIONS: Record<ConfigProblem["kind"], boolean> = {
  missing: true,
  environment_invalid: true,
  legacy_names: false,
  redirect_required: true,
  redirect_invalid: true,
  credentials_differ: true,
  clock_skew: true,
  bridge_unreachable: true,
  reply_invalid: true,
  bridge_environment_differs: true,
  connection_environment_differs: false,
};

const RUNTIME_LABEL = { wms: "the WMS", convex: "Convex" } as const;

export function blocksActions(problems: readonly ConfigProblem[]): boolean {
  return problems.some((problem) => BLOCKS_ACTIONS[problem.kind]);
}

export function problemText(problem: ConfigProblem): string {
  switch (problem.kind) {
    case "missing":
      return problem.runtime === "wms"
        ? `Missing WMS settings: ${problem.names.join(", ")}.`
        : `Convex is set to ${problem.environment} and is missing ${problem.names.join(", ")}.`;
    case "environment_invalid":
      return `INTUIT_ENVIRONMENT in ${RUNTIME_LABEL[problem.runtime]} must be sandbox or production.`;
    case "legacy_names":
      return `${capitalize(RUNTIME_LABEL[problem.runtime])} still has INTUIT_CLIENT_ID or INTUIT_CLIENT_SECRET. Those names are no longer read. Copy their values into ${INTUIT_KEY_NAMES.sandbox.clientId} and ${INTUIT_KEY_NAMES.sandbox.clientSecret} to keep the saved sandbox connection, then delete the old names.`;
    case "redirect_required":
      return "Production needs INTUIT_REDIRECT_URI, an https address that ends in /api/quickbooks/callback.";
    case "redirect_invalid":
      return `The redirect URI is invalid: ${problem.reason.replaceAll("_", " ")}.`;
    case "credentials_differ": {
      const names = INTUIT_KEY_NAMES[problem.environment];
      const switchText =
        problem.environment === "production" ? "INTUIT_ENVIRONMENT=production" : "INTUIT_ENVIRONMENT unset or set to sandbox";
      return `Convex rejected the WMS signature. Convex needs ${switchText} and the same ${names.clientId} and ${names.clientSecret} as the WMS.`;
    }
    case "clock_skew":
      return "The WMS clock and the Convex clock disagree.";
    case "bridge_unreachable":
      return "The QuickBooks bridge did not answer.";
    case "reply_invalid":
      return "The QuickBooks bridge sent a reply this page could not read. Nothing from it is shown.";
    case "bridge_environment_differs":
      return `Convex is set to ${problem.bridge}, and this WMS is set to ${problem.configured}. Set INTUIT_ENVIRONMENT the same way in both places.`;
    case "connection_environment_differs":
      return `The saved connection is ${problem.connection}, and this server is set to ${problem.configured}. Connect again to use ${problem.configured}.`;
  }
}

export function problemKey(problem: ConfigProblem): string {
  switch (problem.kind) {
    case "missing":
      return `${problem.kind}-${problem.runtime}-${problem.names.join("-")}`;
    case "environment_invalid":
    case "legacy_names":
      return `${problem.kind}-${problem.runtime}`;
    case "redirect_invalid":
      return `${problem.kind}-${problem.reason}`;
    case "connection_environment_differs":
      return `${problem.kind}-${problem.connection}-${problem.configured}`;
    default:
      return problem.kind;
  }
}

export function connectionText(connection: QuickBooksView["connection"]): string {
  if (connection.kind === "unknown") return "The connection status is not available.";
  if (connection.kind === "not_connected") return "No QuickBooks company is connected.";
  const name = connection.company?.name ?? "Company name not confirmed yet";
  if (connection.kind === "connected") {
    return `${name} is connected in ${connection.environment}. Realm ${connection.realmId}.`;
  }
  const retry = connection.canRetry ? " Check again can retry the saved tokens." : " Press Connect to authorize again.";
  return `${name} needs attention in ${connection.environment}. Reason: ${connection.reason.replaceAll("_", " ")}.${retry}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
