import "server-only";

import {
  QBO_SIGNATURE_HEADER,
  READ_REPLY_BYTE_LIMIT,
  assertNoCredentialKeys,
  conforms,
  deriveBridgeKey,
  environmentMismatchReplyV,
  isCursorToken,
  isOutcome,
  missingConfigReplyV,
  parseCallbackQuery,
  parseReply,
  sealEnvelope,
  sha256Base64Url,
  type BridgeKey,
  type BridgeOp,
  type BridgeRequest,
  type ConnectionStatus,
  type Outcome,
  type QboEnvironment,
  type ReadPage,
  type ReadStart,
} from "@ths/backend/qbo-protocol";

import type { WmsActor } from "@/lib/require-wms-access";
import { readQuickbooksConfig, type ConfigProblem, type WmsQboConfig } from "@/lib/quickbooks-config";
import { problemText } from "@/lib/quickbooks-copy";

export type { ConfigProblem } from "@/lib/quickbooks-config";

export type QuickBooksView = {
  notice: Outcome | null;
  environment: { value: QboEnvironment; isDefault: boolean } | null;
  redirectUri: string | null;
  problems: ConfigProblem[];
  connection: ConnectionStatus | { kind: "unknown" };
};

export type InventoryReply =
  | { kind: "blocked"; problems: string[] }
  | { kind: "start"; start: ReadStart }
  | { kind: "page"; page: ReadPage };

const BRIDGE_TIMEOUT_MS: Record<BridgeOp, number> = {
  begin: 45_000,
  complete: 45_000,
  status: 45_000,
  check: 45_000,
  inventory_start: 55_000,
  inventory_saved: 30_000,
  inventory_page: 55_000,
};
const INVENTORY_REQUEST_MAX_BYTES = 8_192;

const intuitAuthorize: unique symbol = Symbol("intuitAuthorize");
type AuthorizeUrl = URL & { readonly [intuitAuthorize]: true };
type StatusPath = `/quickbooks?outcome=${Outcome}`;

type BridgeFailure = {
  ok: false;
  outcome: "not_configured" | "bridge_unavailable";
  problems: ConfigProblem[];
};
type BridgeSuccess = { ok: true; json: unknown };

export async function beginConnection(actor: WmsActor, request: Request): Promise<Response> {
  if (crossOrigin(request)) return forbidden();
  const cfg = readQuickbooksConfig(process.env);
  if (!cfg.ok) return seeOther(statusPath("not_configured"));
  if (new URL(cfg.config.redirectUri).origin !== new URL(request.url).origin) {
    return seeOther(statusPath("redirect_mismatch"));
  }
  const posted = await postBridge(cfg.config, actor, {
    op: "begin",
    environment: cfg.config.environment,
    redirectUri: cfg.config.redirectUri,
  });
  if (!posted.ok) return seeOther(statusPath(posted.outcome));
  const reply = parseReply("begin", posted.json);
  const target = reply ? authorizeUrlFrom(reply.authorizeUrl) : null;
  return seeOther(target ?? statusPath("bridge_unavailable"));
}

export async function completeConnection(actor: WmsActor, request: Request): Promise<Response> {
  const cfg = readQuickbooksConfig(process.env);
  if (!cfg.ok) return seeOther(statusPath("not_configured"));
  const callback = parseCallbackQuery(new URL(request.url).searchParams);
  if (callback.kind === "malformed" && callback.state === null) {
    return seeOther(statusPath("malformed_callback"));
  }
  const posted = await postBridge(cfg.config, actor, { op: "complete", callback });
  if (!posted.ok) return seeOther(statusPath(posted.outcome));
  const reply = parseReply("complete", posted.json);
  return seeOther(statusPath(reply?.outcome ?? "bridge_unavailable"));
}

export async function checkConnection(actor: WmsActor, request: Request): Promise<Response> {
  if (crossOrigin(request)) return forbidden();
  const cfg = readQuickbooksConfig(process.env);
  if (!cfg.ok) return seeOther(statusPath("not_configured"));
  const posted = await postBridge(cfg.config, actor, {
    op: "check",
    environment: cfg.config.environment,
  });
  if (!posted.ok) return seeOther(statusPath(posted.outcome));
  const reply = parseReply("check", posted.json);
  return seeOther(statusPath(reply?.outcome ?? "bridge_unavailable"));
}

export async function readConnection(
  actor: WmsActor,
  outcomeParam: string | string[] | undefined,
): Promise<QuickBooksView> {
  const notice = parseOutcome(outcomeParam);
  const cfg = readQuickbooksConfig(process.env);
  if (!cfg.ok) {
    return checkedView({
      notice,
      environment: cfg.environment === null ? null : { value: cfg.environment, isDefault: cfg.environmentIsDefault },
      redirectUri: cfg.redirectUri,
      problems: cfg.problems,
      connection: { kind: "unknown" },
    });
  }
  const posted = await postBridge(cfg.config, actor, { op: "status" });
  const environment = { value: cfg.config.environment, isDefault: cfg.config.environmentIsDefault };
  const notes: ConfigProblem[] = cfg.config.legacyNamesPresent ? [{ kind: "legacy_names", runtime: "wms" }] : [];
  if (!posted.ok) {
    return checkedView({
      notice,
      environment,
      redirectUri: cfg.config.redirectUri,
      problems: [...posted.problems, ...notes],
      connection: { kind: "unknown" },
    });
  }
  const reply = parseReply("status", posted.json);
  if (reply === null) {
    return checkedView({
      notice,
      environment,
      redirectUri: cfg.config.redirectUri,
      problems: [{ kind: "reply_invalid" }, ...notes],
      connection: { kind: "unknown" },
    });
  }
  const problems: ConfigProblem[] = [...notes];
  if (reply.status.kind !== "not_connected" && reply.status.environment !== cfg.config.environment) {
    problems.push({
      kind: "connection_environment_differs",
      connection: reply.status.environment,
      configured: cfg.config.environment,
    });
  }
  return checkedView({
    notice,
    environment,
    redirectUri: cfg.config.redirectUri,
    problems,
    connection: reply.status,
  });
}

export async function relayInventory(actor: WmsActor, request: Request): Promise<Response> {
  if (crossOrigin(request)) return forbidden();
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
    return new Response(null, { status: 415, headers: { "Cache-Control": "no-store" } });
  }
  const ask = parseInventoryRequest(await request.text());
  if (ask === null) return new Response(null, { status: 400, headers: { "Cache-Control": "no-store" } });
  const cfg = readQuickbooksConfig(process.env);
  if (!cfg.ok) return inventoryJson(blocked(cfg.problems));
  const environment = cfg.config.environment;
  if (ask.op !== "page") {
    const op = ask.op === "start" ? "inventory_start" : "inventory_saved";
    const posted = await postBridge(cfg.config, actor, { op, environment });
    if (!posted.ok) return inventoryJson(blocked(posted.problems));
    const reply = parseReply(op, posted.json);
    return inventoryJson(reply === null ? replyInvalid() : { kind: "start", start: reply.start });
  }
  const posted = await postBridge(cfg.config, actor, { op: "inventory_page", environment, cursor: ask.cursor });
  if (!posted.ok) return inventoryJson(blocked(posted.problems));
  const reply = parseReply("inventory_page", posted.json);
  return inventoryJson(reply === null ? replyInvalid() : { kind: "page", page: reply.page });
}

function parseInventoryRequest(text: string): { op: "start" | "saved" } | { op: "page"; cursor: string } | null {
  if (text.length > INVENTORY_REQUEST_MAX_BYTES) return null;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(body)) return null;
  if ((body.op === "start" || body.op === "saved") && Object.keys(body).length === 1) return { op: body.op };
  if (body.op === "page" && Object.keys(body).length === 2 && isCursorToken(body.cursor)) {
    return { op: "page", cursor: body.cursor };
  }
  return null;
}

function blocked(problems: ConfigProblem[]): InventoryReply {
  return { kind: "blocked", problems: problems.map(problemText) };
}

function replyInvalid(): InventoryReply {
  return blocked([{ kind: "reply_invalid" }]);
}

function oversized(reply: InventoryReply): InventoryReply {
  if (reply.kind !== "page" || reply.page.kind === "stopped") return replyInvalid();
  const source = reply.page.kind === "qbo_last" ? "qbo" : reply.page.kind;
  return { kind: "page", page: { kind: "stopped", stop: { kind: "page_too_large", source, page: reply.page.page } } };
}

function inventoryJson(reply: InventoryReply): Response {
  const body = JSON.stringify(checked(reply));
  const bytes = new TextEncoder().encode(body).byteLength;
  if (bytes > READ_REPLY_BYTE_LIMIT) return inventoryJson(oversized(reply));
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "application/json", "Content-Length": String(bytes), "Cache-Control": "no-store" },
  });
}

function checkedView(view: QuickBooksView): QuickBooksView {
  return checked(view);
}

function checked<T>(value: T): T {
  assertNoCredentialKeys(value);
  return value;
}

function parseOutcome(value: string | string[] | undefined): Outcome | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined) return null;
  return isOutcome(raw) ? raw : null;
}

let cachedKey: { clientId: string; fingerprint: string; key: Promise<BridgeKey> } | null = null;

async function bridgeKeyFor(clientId: string, clientSecret: string): Promise<BridgeKey> {
  const fingerprint = await sha256Base64Url(clientSecret);
  if (cachedKey !== null && cachedKey.clientId === clientId && cachedKey.fingerprint === fingerprint) {
    return cachedKey.key;
  }
  const key = deriveBridgeKey(clientId, clientSecret);
  cachedKey = { clientId, fingerprint, key };
  return key;
}

async function postBridge(
  cfg: WmsQboConfig,
  actor: WmsActor,
  request: BridgeRequest,
): Promise<BridgeSuccess | BridgeFailure> {
  let response: Response;
  try {
    const key = await bridgeKeyFor(cfg.clientId, cfg.clientSecret);
    const sealed = await sealEnvelope(key, {
      v: 1,
      issuedAt: Date.now(),
      actor: { userId: actor.userId, orgId: actor.orgId },
      request,
    });
    response = await fetch(cfg.bridgeUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [QBO_SIGNATURE_HEADER]: sealed.signature,
      },
      body: sealed.body,
      cache: "no-store",
      signal: AbortSignal.timeout(BRIDGE_TIMEOUT_MS[request.op]),
    });
  } catch {
    return { ok: false, outcome: "bridge_unavailable", problems: [{ kind: "bridge_unreachable" }] };
  }
  const json = await readJson(response);
  if (response.status === 200) return { ok: true, json };
  const notConfigured = (...problems: ConfigProblem[]): BridgeFailure => ({ ok: false, outcome: "not_configured", problems });
  if (response.status === 401 && isRecord(json) && json.error === "bad_signature") {
    return notConfigured({ kind: "credentials_differ", environment: cfg.environment });
  }
  if (response.status === 401 && isRecord(json) && json.error === "stale") return notConfigured({ kind: "clock_skew" });
  if (response.status === 409 && conforms(environmentMismatchReplyV, json)) {
    return notConfigured({ kind: "bridge_environment_differs", bridge: json.configured, configured: cfg.environment });
  }
  if (response.status === 503 && conforms(missingConfigReplyV, json)) {
    const legacy: ConfigProblem[] = json.legacyPresent ? [{ kind: "legacy_names", runtime: "convex" }] : [];
    const problem: ConfigProblem =
      json.problem.kind === "missing"
        ? { kind: "missing", runtime: "convex", environment: json.problem.environment, names: json.problem.names }
        : { kind: "environment_invalid", runtime: "convex" };
    return notConfigured(problem, ...legacy);
  }
  return { ok: false, outcome: "bridge_unavailable", problems: [{ kind: "bridge_unreachable" }] };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return JSON.parse(await response.text());
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function statusPath(outcome: Outcome): StatusPath {
  return `/quickbooks?outcome=${outcome}`;
}

function authorizeUrlFrom(raw: string): AuthorizeUrl | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.origin !== "https://appcenter.intuit.com" || url.pathname !== "/connect/oauth2") return null;
  return stampAuthorizeUrl(url);
}

function stampAuthorizeUrl(url: URL): AuthorizeUrl {
  return Object.assign(url, authorizeProof());
}

function authorizeProof(): { readonly [intuitAuthorize]: true } {
  return { [intuitAuthorize]: true };
}

function seeOther(target: StatusPath | AuthorizeUrl): Response {
  const location = typeof target === "string" ? target : target.href;
  return new Response(null, {
    status: 303,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function forbidden(): Response {
  return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
}

function crossOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  return origin !== new URL(request.url).origin;
}
