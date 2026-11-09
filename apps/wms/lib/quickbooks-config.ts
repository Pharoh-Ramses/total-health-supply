import "server-only";

import {
  QBO_BRIDGE_PATH,
  QBO_CALLBACK_PATH,
  QBO_SANDBOX_DEFAULT_REDIRECT_URI,
  resolveIntuitCredentials,
  type IntuitKeyName,
  type QboEnvironment,
} from "@ths/backend/qbo-protocol";

const SITE_URL_NAME = "NEXT_PUBLIC_CONVEX_SITE_URL";
export type WmsConfigName = IntuitKeyName | typeof SITE_URL_NAME;
export type Runtime = "wms" | "convex";

export type ConfigProblem =
  | { kind: "missing"; runtime: "wms"; names: WmsConfigName[] }
  | { kind: "missing"; runtime: "convex"; environment: QboEnvironment; names: IntuitKeyName[] }
  | { kind: "environment_invalid"; runtime: Runtime }
  | { kind: "legacy_names"; runtime: Runtime }
  | { kind: "redirect_required" }
  | {
      kind: "redirect_invalid";
      reason: "not_absolute" | "wrong_path" | "query_or_fragment" | "needs_https" | "http_needs_localhost";
    }
  | { kind: "credentials_differ"; environment: QboEnvironment }
  | { kind: "clock_skew" }
  | { kind: "bridge_unreachable" }
  | { kind: "reply_invalid" }
  | { kind: "bridge_environment_differs"; bridge: QboEnvironment; configured: QboEnvironment }
  | { kind: "connection_environment_differs"; connection: QboEnvironment; configured: QboEnvironment };

export type WmsQboConfig = {
  environment: QboEnvironment;
  environmentIsDefault: boolean;
  legacyNamesPresent: boolean;
  redirectUri: string;
  bridgeUrl: string;
  clientId: string;
  clientSecret: string;
};

export type ReadConfigResult =
  | { ok: true; config: WmsQboConfig }
  | {
      ok: false;
      problems: ConfigProblem[];
      environment: QboEnvironment | null;
      environmentIsDefault: boolean;
      redirectUri: string | null;
    };

export function readQuickbooksConfig(env: { readonly [name: string]: string | undefined }): ReadConfigResult {
  const problems: ConfigProblem[] = [];
  const credentials = resolveIntuitCredentials(env);
  const { environment, environmentIsDefault } = credentials;
  const missing: WmsConfigName[] = [];
  if (!credentials.ok && credentials.problem.kind === "environment_invalid") {
    problems.push({ kind: "environment_invalid", runtime: "wms" });
  }
  if (!credentials.ok && credentials.problem.kind === "missing") missing.push(...credentials.problem.names);

  const rawRedirect = env.INTUIT_REDIRECT_URI?.trim() ?? "";
  let redirectUri: string | null = null;
  if (rawRedirect !== "") redirectUri = rawRedirect;
  else if (environment === "sandbox") redirectUri = QBO_SANDBOX_DEFAULT_REDIRECT_URI;
  else if (environment === "production") problems.push({ kind: "redirect_required" });
  if (redirectUri !== null) problems.push(...redirectProblems(redirectUri, environment));

  const site = env[SITE_URL_NAME]?.trim() ?? "";
  if (site === "") missing.push(SITE_URL_NAME);
  const bridgeUrl = site === "" ? null : bridgeUrlFor(site);
  if (site !== "" && bridgeUrl === null) problems.push({ kind: "bridge_unreachable" });
  if (missing.length > 0) problems.push({ kind: "missing", runtime: "wms", names: missing });
  if (credentials.legacyPresent && !credentials.ok) problems.push({ kind: "legacy_names", runtime: "wms" });

  if (!credentials.ok || problems.length > 0 || redirectUri === null || bridgeUrl === null) {
    return { ok: false, problems, environment, environmentIsDefault, redirectUri };
  }
  return {
    ok: true,
    config: {
      environment: credentials.environment,
      environmentIsDefault,
      legacyNamesPresent: credentials.legacyPresent,
      redirectUri,
      bridgeUrl,
      clientId: credentials.clientId,
      clientSecret: credentials.clientSecret,
    },
  };
}

function redirectProblems(redirectUri: string, environment: QboEnvironment | null): ConfigProblem[] {
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return [{ kind: "redirect_invalid", reason: "not_absolute" }];
  }
  const problems: ConfigProblem[] = [];
  if (url.pathname !== QBO_CALLBACK_PATH) problems.push({ kind: "redirect_invalid", reason: "wrong_path" });
  if (url.search !== "" || url.hash !== "") problems.push({ kind: "redirect_invalid", reason: "query_or_fragment" });
  if (environment === "production" && url.protocol !== "https:") {
    problems.push({ kind: "redirect_invalid", reason: "needs_https" });
  }
  if (environment === "sandbox" && url.protocol === "http:" && url.hostname !== "localhost") {
    problems.push({ kind: "redirect_invalid", reason: "http_needs_localhost" });
  }
  return problems;
}

function bridgeUrlFor(site: string): string | null {
  try {
    const url = new URL(QBO_BRIDGE_PATH, site);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}
