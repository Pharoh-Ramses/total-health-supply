import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { StorefrontCommands } from "@ths/backend/commands";

type Env = Record<string, string | undefined>;

/** The Convex HTTP origin. CONVEX_SITE_URL wins; a *.convex.cloud client URL maps to its *.convex.site twin. */
export function convexSiteUrl(env: Env): string | null {
  const explicit = env.CONVEX_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const client = env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!client) return null;
  try {
    const url = new URL(client);
    if (!url.hostname.endsWith(".convex.cloud")) return null;
    url.hostname = url.hostname.replace(/\.convex\.cloud$/, ".convex.site");
    return url.origin;
  } catch {
    return null;
  }
}

export class StorefrontCommandError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Server-only write into Convex. It refuses to run without the bearer, so a
 * missing secret fails the request instead of falling back to a public call.
 */
export async function storefrontCommand<K extends keyof StorefrontCommands>(
  command: K,
  args: FunctionArgs<StorefrontCommands[K]>,
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<FunctionReturnType<StorefrontCommands[K]>> {
  const site = convexSiteUrl(env);
  const bearer = env.STOREFRONT_COMMAND_BEARER?.trim();
  if (!site || !bearer) {
    throw new StorefrontCommandError("not_configured", "Set STOREFRONT_COMMAND_BEARER and the Convex site URL on the storefront server.");
  }
  const response = await fetchImpl(`${site}/storefront/command`, {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    body: JSON.stringify({ command, args }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const body: unknown = await response.json().catch(() => null);
  if (typeof body === "object" && body !== null && "ok" in body && body.ok === true && "result" in body) {
    return body.result as FunctionReturnType<StorefrontCommands[K]>;
  }
  const error = typeof body === "object" && body !== null && "error" in body ? body.error : null;
  const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : `http_${response.status}`;
  const message =
    typeof error === "object" && error !== null && "message" in error && typeof error.message === "string" ? error.message : "Storefront command failed.";
  throw new StorefrontCommandError(code, message);
}
