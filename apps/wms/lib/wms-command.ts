import "server-only";

import type { WmsCommands } from "@ths/backend/commands";
import type { FunctionArgs, FunctionReturnType } from "convex/server";

import type { WmsActor } from "@/lib/require-wms-access";

type Env = Record<string, string | undefined>;
export type WmsCommandName = keyof WmsCommands;
export type WmsCommandArgs<K extends WmsCommandName> = Omit<
  FunctionArgs<WmsCommands[K]>,
  "actor"
>;
export type WmsCommandResult<K extends WmsCommandName> =
  | { ok: true; result: FunctionReturnType<WmsCommands[K]> }
  | { ok: false; code: string; message: string };

function target(env: Env): { url: string; bearer: string } | null {
  const site = env.NEXT_PUBLIC_CONVEX_SITE_URL?.trim().replace(/\/+$/, "");
  const bearer = env.WMS_COMMAND_BEARER?.trim();
  if (!site || !bearer) return null;
  try {
    const url = new URL("/wms/command", site);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return { url: url.toString(), bearer };
  } catch {
    return null;
  }
}

/**
 * Sends one staff command to Convex with the server-only WMS bearer. The
 * caller must have passed requireWmsAccess; its actor is recorded with the write.
 */
export async function wmsCommand<K extends WmsCommandName>(
  actor: WmsActor,
  command: K,
  args: WmsCommandArgs<K>,
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<WmsCommandResult<K>> {
  const found = target(env);
  if (!found) {
    return {
      ok: false,
      code: "not_configured",
      message:
        "Set WMS_COMMAND_BEARER and NEXT_PUBLIC_CONVEX_SITE_URL on the WMS server.",
    };
  }
  let response: Response;
  try {
    response = await fetchImpl(found.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${found.bearer}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        command,
        args,
        actor: { userId: actor.userId, orgId: actor.orgId },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return {
      ok: false,
      code: "unreachable",
      message:
        "Convex did not answer. Nothing was confirmed; check the record before trying again.",
    };
  }
  const body: unknown = await response.json().catch(() => null);
  if (isRecord(body) && body.ok === true && "result" in body) {
    return {
      ok: true,
      result: body.result as FunctionReturnType<WmsCommands[K]>,
    };
  }
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  return {
    ok: false,
    code:
      typeof error.code === "string" ? error.code : `http_${response.status}`,
    message:
      typeof error.message === "string" ? error.message : "The command failed.",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
