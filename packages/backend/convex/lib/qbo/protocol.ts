import { v, type Infer, type OptionalProperty, type Validator } from "convex/values";

export const QBO_BRIDGE_PATH = "/qbo/bridge";
export const QBO_SIGNATURE_HEADER = "x-ths-qbo-signature";
export const QBO_BRIDGE_MAX_SKEW_MS = 120_000;
export const QBO_CALLBACK_PATH = "/api/quickbooks/callback";
export const QBO_SANDBOX_DEFAULT_REDIRECT_URI = "http://localhost:3001/api/quickbooks/callback";

export const qboEnvironmentV = v.union(v.literal("sandbox"), v.literal("production"));
export type QboEnvironment = Infer<typeof qboEnvironmentV>;
export type RealmId = string & { readonly __brand: "RealmId" };
export type BridgeActor = { userId: string; orgId: string };

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function literals<const T extends readonly [string, ...string[]]>(values: T) {
  return v.union(...values.map((value: T[number]) => v.literal(value)));
}

export const INTUIT_KEY_NAMES = {
  sandbox: { clientId: "INTUIT_DEV_CLIENT_ID", clientSecret: "INTUIT_DEV_CLIENT_SECRET" },
  production: { clientId: "INTUIT_PROD_CLIENT_ID", clientSecret: "INTUIT_PROD_CLIENT_SECRET" },
} as const;
export type IntuitKeyName = (typeof INTUIT_KEY_NAMES)[QboEnvironment]["clientId" | "clientSecret"];
const LEGACY_KEY_NAMES = ["INTUIT_CLIENT_ID", "INTUIT_CLIENT_SECRET"] as const;
const intuitKeyNameV = literals([
  INTUIT_KEY_NAMES.sandbox.clientId,
  INTUIT_KEY_NAMES.sandbox.clientSecret,
  INTUIT_KEY_NAMES.production.clientId,
  INTUIT_KEY_NAMES.production.clientSecret,
]);

export const intuitConfigProblemV = v.union(
  v.object({ kind: v.literal("environment_invalid") }),
  v.object({ kind: v.literal("missing"), environment: qboEnvironmentV, names: v.array(intuitKeyNameV) }),
);
export type IntuitConfigProblem = Infer<typeof intuitConfigProblemV>;

export type IntuitCredentials =
  | {
      ok: true;
      environment: QboEnvironment;
      environmentIsDefault: boolean;
      clientId: string;
      clientSecret: string;
      legacyPresent: boolean;
    }
  | {
      ok: false;
      problem: IntuitConfigProblem;
      environment: QboEnvironment | null;
      environmentIsDefault: boolean;
      legacyPresent: boolean;
    };

export function resolveIntuitCredentials(env: { readonly [name: string]: string | undefined }): IntuitCredentials {
  const legacyPresent = LEGACY_KEY_NAMES.some((name) => filled(env[name]) !== null);
  const raw = env.INTUIT_ENVIRONMENT?.trim() ?? "";
  const environmentIsDefault = raw === "";
  const environment = environmentIsDefault ? "sandbox" : isQboEnvironment(raw) ? raw : null;
  if (environment === null) {
    return { ok: false, problem: { kind: "environment_invalid" }, environment, environmentIsDefault, legacyPresent };
  }
  const names = INTUIT_KEY_NAMES[environment];
  const clientId = filled(env[names.clientId]);
  const clientSecret = filled(env[names.clientSecret]);
  if (clientId === null || clientSecret === null) {
    const missing: IntuitKeyName[] = [];
    if (clientId === null) missing.push(names.clientId);
    if (clientSecret === null) missing.push(names.clientSecret);
    return {
      ok: false,
      problem: { kind: "missing", environment, names: missing },
      environment,
      environmentIsDefault,
      legacyPresent,
    };
  }
  return { ok: true, environment, environmentIsDefault, clientId, clientSecret, legacyPresent };
}

function filled(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

export const companySummaryV = v.object({
  name: v.string(),
  legalName: v.union(v.string(), v.null()),
  country: v.union(v.string(), v.null()),
});
const stageV = v.union(v.literal("token"), v.literal("api"));
export const checkObservationV = v.union(
  v.object({ kind: v.literal("never") }),
  v.object({ kind: v.literal("ok"), at: v.number() }),
  v.object({
    kind: v.literal("unavailable"),
    at: v.number(),
    stage: stageV,
    status: v.union(v.number(), v.null()),
    intuitTid: v.union(v.string(), v.null()),
  }),
  v.object({
    kind: v.literal("refused"),
    at: v.number(),
    stage: stageV,
    status: v.number(),
    intuitTid: v.union(v.string(), v.null()),
  }),
);
export type CompanySummary = Infer<typeof companySummaryV>;
export type CheckObservation = Infer<typeof checkObservationV>;

export const reconnectReasonV = literals(["refresh_rejected", "access_rejected", "refresh_expired", "unreadable"]);
export type ReconnectReason = Infer<typeof reconnectReasonV>;

const connectionFieldsV = {
  environment: qboEnvironmentV,
  realmId: v.string(),
  company: v.union(companySummaryV, v.null()),
  lastCheck: checkObservationV,
};
export const connectionStatusV = v.union(
  v.object({ kind: v.literal("not_connected") }),
  v.object({
    kind: v.literal("connected"),
    ...connectionFieldsV,
    connectedAt: v.number(),
    authorizationExpiresAt: v.number(),
  }),
  v.object({
    kind: v.literal("reconnect_required"),
    ...connectionFieldsV,
    reason: reconnectReasonV,
    since: v.number(),
    canRetry: v.boolean(),
  }),
);
export type ConnectionStatus = Infer<typeof connectionStatusV>;

export const CONNECT_OUTCOMES = [
  "connected",
  "connected_unverified",
  "declined",
  "invalid_scope",
  "state_invalid",
  "state_expired",
  "malformed_callback",
  "code_rejected",
  "client_rejected",
  "provider_unavailable",
] as const;
export const CHECK_OUTCOMES = [
  "check_ok",
  "check_unavailable",
  "check_refused",
  "reconnect_required",
  "not_connected",
  "environment_changed",
] as const;
export const WMS_OUTCOMES = ["not_configured", "redirect_mismatch", "bridge_unavailable"] as const;
export const OUTCOMES = [...CONNECT_OUTCOMES, ...CHECK_OUTCOMES, ...WMS_OUTCOMES] as const;
export type ConnectOutcome = (typeof CONNECT_OUTCOMES)[number];
export type CheckOutcome = (typeof CHECK_OUTCOMES)[number];
export type Outcome = (typeof OUTCOMES)[number];

export const skuStatusV = literals(["active", "draft", "archived"]);

export const READ_TTL_MS = 20 * 60_000;
export const READ_PAGE_LIMIT = 2_000;
export const READ_CATALOG_PAGE_SIZE = 1_000;
export const READ_PAGE_BYTE_BUDGET = 1_000_000;
export const READ_REPLY_BYTE_LIMIT = 1_500_000;
export const READ_CURSOR_MAX_LENGTH = 4_096;
export const READ_SOURCES = ["levels", "skus", "qbo"] as const;
export type ReadSource = (typeof READ_SOURCES)[number];
const readSourceV = literals(READ_SOURCES);

export const qboItemV = v.object({
  id: v.string(),
  name: v.string(),
  fullName: v.string(),
  sku: v.union(v.string(), v.null()),
  type: v.string(),
  active: v.boolean(),
  trackQtyOnHand: v.boolean(),
  qtyOnHand: v.union(v.number(), v.null()),
});
export type QboItem = Infer<typeof qboItemV>;

export const levelRowV = v.object({
  skuId: v.string(),
  location: literals(["counted", "qbo", "missing"]),
  onHand: v.number(),
});
export type LevelRow = Infer<typeof levelRowV>;

export const skuRowV = v.object({
  id: v.string(),
  sku: v.string(),
  title: v.string(),
  status: skuStatusV,
  qboItemId: v.union(v.string(), v.null()),
});
export type SkuRow = Infer<typeof skuRowV>;

export const readStopV = v.union(
  v.object({ kind: v.literal("not_connected") }),
  v.object({ kind: v.literal("reconnect_required"), reason: reconnectReasonV }),
  v.object({ kind: v.literal("environment_changed") }),
  v.object({ kind: v.literal("busy") }),
  v.object({
    kind: v.literal("provider_failed"),
    stage: stageV,
    failure: literals(["unavailable", "refused"]),
    status: v.union(v.number(), v.null()),
    faultCode: v.union(v.string(), v.null()),
    intuitTid: v.union(v.string(), v.null()),
  }),
  v.object({ kind: v.literal("malformed_response"), page: v.union(v.number(), v.null()) }),
  v.object({ kind: v.literal("connection_changed") }),
  v.object({ kind: v.literal("expired") }),
  v.object({ kind: v.literal("bad_cursor") }),
  v.object({ kind: v.literal("page_limit"), source: readSourceV, limit: v.number() }),
  v.object({ kind: v.literal("page_too_large"), source: readSourceV, page: v.number() }),
  v.object({ kind: v.literal("catalog_unavailable"), source: literals(["levels", "skus"]) }),
  v.object({ kind: v.literal("no_saved_read") }),
  v.object({ kind: v.literal("saved_unavailable") }),
  v.object({
    kind: v.literal("save_refused"),
    reason: literals(["duplicate_id", "count_mismatch", "out_of_order", "closed"]),
  }),
);
export type ReadStop = Infer<typeof readStopV>;

export const qboSourceV = v.union(
  v.object({ kind: v.literal("refresh") }),
  v.object({ kind: v.literal("saved"), finishedAt: v.number() }),
);
export type QboSource = Infer<typeof qboSourceV>;

const nextV = v.union(v.string(), v.null());
export const readStartV = v.union(
  v.object({
    kind: v.literal("started"),
    environment: qboEnvironmentV,
    realmId: v.string(),
    companyName: v.union(v.string(), v.null()),
    startedAt: v.number(),
    expiresAt: v.number(),
    qboCount: v.number(),
    qboSource: qboSourceV,
    cursors: v.object({ levels: v.string(), skus: v.string(), qbo: v.string() }),
  }),
  v.object({ kind: v.literal("stopped"), stop: readStopV }),
);
export type ReadStart = Infer<typeof readStartV>;
export type ReadStarted = Extract<ReadStart, { kind: "started" }>;

export const readPageV = v.union(
  v.object({ kind: v.literal("levels"), page: v.number(), rows: v.array(levelRowV), next: nextV }),
  v.object({ kind: v.literal("skus"), page: v.number(), rows: v.array(skuRowV), next: nextV }),
  v.object({ kind: v.literal("qbo"), page: v.number(), items: v.array(qboItemV), next: v.string() }),
  v.object({ kind: v.literal("qbo_last"), page: v.number(), items: v.array(qboItemV), countAtEnd: v.number() }),
  v.object({ kind: v.literal("stopped"), stop: readStopV }),
);
export type ReadPage = Infer<typeof readPageV>;

const readBindingV = v.object({
  userId: v.string(),
  orgId: v.string(),
  environment: qboEnvironmentV,
  realmId: v.string(),
  startedAt: v.number(),
  expiresAt: v.number(),
});
const readCursorV = v.union(
  v.object({ read: readBindingV, source: literals(["levels", "skus"]), page: v.number(), after: nextV }),
  v.object({ read: readBindingV, source: v.literal("qbo"), page: v.number(), start: v.number(), saveId: v.string() }),
  v.object({ read: readBindingV, source: v.literal("qbo_saved"), page: v.number(), saveId: v.string() }),
);
export type ReadBinding = Infer<typeof readBindingV>;
export type ReadCursor = Infer<typeof readCursorV>;

export type CallbackInput =
  | { kind: "granted"; state: string; code: string; realmId: RealmId }
  | { kind: "declined"; state: string; error: "access_denied" | "invalid_scope" | "other" }
  | { kind: "malformed"; state: string | null };

export type BridgeRequest =
  | { op: "begin"; environment: QboEnvironment; redirectUri: string }
  | { op: "complete"; callback: CallbackInput }
  | { op: "status" }
  | { op: "check"; environment: QboEnvironment }
  | { op: "inventory_start"; environment: QboEnvironment }
  | { op: "inventory_saved"; environment: QboEnvironment }
  | { op: "inventory_page"; environment: QboEnvironment; cursor: string };
export type BridgeOp = BridgeRequest["op"];

const BRIDGE_REPLY_V = {
  begin: v.object({ authorizeUrl: v.string() }),
  complete: v.object({ outcome: literals(CONNECT_OUTCOMES) }),
  status: v.object({ status: connectionStatusV }),
  check: v.object({ outcome: literals(CHECK_OUTCOMES) }),
  inventory_start: v.object({ start: readStartV }),
  inventory_saved: v.object({ start: readStartV }),
  inventory_page: v.object({ page: readPageV }),
} satisfies Record<BridgeOp, AnyValidator>;
export type BridgeReplies = { [Op in BridgeOp]: Infer<(typeof BRIDGE_REPLY_V)[Op]> };

export const missingConfigReplyV = v.object({
  error: v.literal("missing_config"),
  problem: intuitConfigProblemV,
  legacyPresent: v.boolean(),
});
export const environmentMismatchReplyV = v.object({
  error: v.literal("environment_mismatch"),
  configured: qboEnvironmentV,
});

export type BridgeEnvelope = { v: 1; issuedAt: number; actor: BridgeActor; request: BridgeRequest };
export type BridgeRejection = "bad_signature" | "stale" | "malformed";
export type BridgeKey = CryptoKey & { readonly __brand: "QboBridgeKey" };

type AnyValidator = Validator<any, OptionalProperty, any>;

export function conforms<V extends AnyValidator>(validator: V, value: unknown): value is Infer<V> {
  return matches(validator, value);
}

function matches(validator: AnyValidator, value: unknown): boolean {
  switch (validator.kind) {
    case "string":
      return typeof value === "string";
    case "float64":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "null":
      return value === null;
    case "literal":
      return value === validator.value;
    case "array":
      return Array.isArray(value) && value.every((item) => matches(validator.element, item));
    case "union":
      return validator.members.some((member) => matches(member, value));
    case "object": {
      if (!isRecord(value)) return false;
      const fields: Record<string, AnyValidator> = validator.fields;
      if (!Object.keys(value).every((key) => hasOwn(fields, key))) return false;
      return Object.entries(fields).every(([key, field]) =>
        hasOwn(value, key) ? matches(field, value[key]) : field.isOptional === "optional",
      );
    }
    case "id":
    case "int64":
    case "commitTs":
    case "bytes":
    case "any":
    case "record":
      return false;
  }
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function parseReply<Op extends BridgeOp>(op: Op, json: unknown): BridgeReplies[Op] | null {
  return matches(BRIDGE_REPLY_V[op], json) ? (json as BridgeReplies[Op]) : null;
}

const CREDENTIAL_KEYS = new Set([
  "accessToken",
  "refreshToken",
  "access_token",
  "refresh_token",
  "client_secret",
  "clientSecret",
  "authorization",
  "code",
  "id_token",
  "sealed",
]);

export function assertNoCredentialKeys(value: unknown): void {
  const seen = new Set<unknown>();
  const walk = (node: unknown) => {
    if (typeof node !== "object" || node === null) return;
    if (seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (CREDENTIAL_KEYS.has(key)) {
        throw new Error("QuickBooks reply included a credential field");
      }
      walk(child);
    }
  };
  walk(value);
}

export function isQboEnvironment(value: unknown): value is QboEnvironment {
  return value === "sandbox" || value === "production";
}

export function isRealmId(value: string): value is RealmId {
  return /^\d{1,32}$/.test(value);
}

const outcomeSet = new Set<string>(OUTCOMES);

export function isOutcome(value: string): value is Outcome {
  return outcomeSet.has(value);
}

function one(query: URLSearchParams, name: string): string | null {
  const values = query.getAll(name);
  return values.length === 1 ? values[0] : null;
}

function isState(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function parseCallbackQuery(query: URLSearchParams): CallbackInput {
  const stateValue = one(query, "state");
  const state = stateValue !== null && isState(stateValue) ? stateValue : null;
  const error = one(query, "error");
  if (error !== null) {
    if (state === null) return { kind: "malformed", state: null };
    if (error === "access_denied" || error === "invalid_scope") {
      return { kind: "declined", state, error };
    }
    return { kind: "declined", state, error: "other" };
  }
  const code = one(query, "code");
  const realm = one(query, "realmId");
  if (
    state !== null &&
    code !== null &&
    realm !== null &&
    /^[\x21-\x7e]{1,512}$/.test(code) &&
    isRealmId(realm)
  ) {
    return { kind: "granted", state, code, realmId: realm };
  }
  return { kind: "malformed", state };
}

export function isolatedBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function base64UrlToBytes(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(value) || value.length === 0) return null;
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  try {
    const binary = atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

export async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
}

export async function hkdfKey(secret: string, info: string, usage: "hmac" | "aes-gcm"): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", textEncoder.encode(secret), "HKDF", false, ["deriveKey"]);
  if (usage === "hmac") {
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: textEncoder.encode("ths-wms-qbo"), info: textEncoder.encode(info) },
      material,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign", "verify"],
    );
  }
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: textEncoder.encode("ths-wms-qbo"), info: textEncoder.encode(info) },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function deriveBridgeKey(clientId: string, clientSecret: string): Promise<BridgeKey> {
  const key = await hkdfKey(clientSecret, `bridge-v1|${clientId}`, "hmac");
  if (!isBridgeKey(key)) throw new Error("QuickBooks bridge key was not an HMAC key");
  return key;
}

function isBridgeKey(key: CryptoKey): key is BridgeKey {
  return key.algorithm.name === "HMAC";
}

export async function sealEnvelope(
  key: BridgeKey,
  envelope: BridgeEnvelope,
): Promise<{ body: string; signature: string }> {
  const body = JSON.stringify({ ...envelope, nonce: crypto.randomUUID() });
  const signature = await crypto.subtle.sign("HMAC", key, textEncoder.encode(body));
  return { body, signature: `v1=${bytesToBase64Url(new Uint8Array(signature))}` };
}

export async function openEnvelope(
  key: BridgeKey,
  body: string,
  signature: string | null,
  now: number,
): Promise<{ ok: true; envelope: BridgeEnvelope } | { ok: false; reason: BridgeRejection }> {
  const signatureBytes = signature?.startsWith("v1=") ? base64UrlToBytes(signature.slice(3)) : null;
  const verified =
    signatureBytes === null
      ? false
      : await crypto.subtle.verify("HMAC", key, isolatedBuffer(signatureBytes), textEncoder.encode(body));
  if (!verified) return { ok: false, reason: "bad_signature" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const envelope = parseEnvelope(parsed);
  if (envelope === null) return { ok: false, reason: "malformed" };
  if (Math.abs(now - envelope.issuedAt) > QBO_BRIDGE_MAX_SKEW_MS) return { ok: false, reason: "stale" };
  return { ok: true, envelope };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCallbackInput(value: unknown): CallbackInput | null {
  if (!isRecord(value) || typeof value.kind !== "string") return null;
  if (value.kind === "malformed") {
    if (value.state !== null && typeof value.state !== "string") return null;
    if (typeof value.state === "string" && !isState(value.state)) return null;
    return { kind: "malformed", state: value.state };
  }
  if (typeof value.state !== "string" || !isState(value.state)) return null;
  if (value.kind === "declined") {
    if (value.error !== "access_denied" && value.error !== "invalid_scope" && value.error !== "other") return null;
    return { kind: "declined", state: value.state, error: value.error };
  }
  if (value.kind !== "granted") return null;
  if (typeof value.code !== "string" || !/^[\x21-\x7e]{1,512}$/.test(value.code)) return null;
  if (typeof value.realmId !== "string" || !isRealmId(value.realmId)) return null;
  return { kind: "granted", state: value.state, code: value.code, realmId: value.realmId };
}

function parseActor(value: unknown): BridgeActor | null {
  if (!isRecord(value)) return null;
  if (typeof value.userId !== "string" || value.userId.length === 0) return null;
  if (typeof value.orgId !== "string" || value.orgId.length === 0) return null;
  return { userId: value.userId, orgId: value.orgId };
}

function parseRequest(value: unknown): BridgeRequest | null {
  if (!isRecord(value)) return null;
  if (value.op === "status") return { op: "status" };
  if (value.op === "check" || value.op === "inventory_start" || value.op === "inventory_saved") {
    if (!isQboEnvironment(value.environment)) return null;
    return { op: value.op, environment: value.environment };
  }
  if (value.op === "inventory_page") {
    if (!isQboEnvironment(value.environment) || !isCursorToken(value.cursor)) return null;
    return { op: "inventory_page", environment: value.environment, cursor: value.cursor };
  }
  if (value.op === "begin") {
    if (!isQboEnvironment(value.environment)) return null;
    if (typeof value.redirectUri !== "string" || value.redirectUri.length === 0) return null;
    return { op: "begin", environment: value.environment, redirectUri: value.redirectUri };
  }
  if (value.op !== "complete") return null;
  const callback = parseCallbackInput(value.callback);
  if (callback === null) return null;
  return { op: "complete", callback };
}

function parseEnvelope(value: unknown): BridgeEnvelope | null {
  if (!isRecord(value) || value.v !== 1) return null;
  if (typeof value.issuedAt !== "number" || !Number.isFinite(value.issuedAt)) return null;
  const actor = parseActor(value.actor);
  const request = parseRequest(value.request);
  if (actor === null || request === null) return null;
  return { v: 1, issuedAt: value.issuedAt, actor, request };
}

const CURSOR_DOMAIN = "qbo-read-cursor-v1.";

export function isCursorToken(value: unknown): value is string {
  return typeof value === "string" && value.length <= READ_CURSOR_MAX_LENGTH && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(value);
}

export async function sealCursor(key: BridgeKey, cursor: ReadCursor): Promise<string> {
  const payload = bytesToBase64Url(textEncoder.encode(JSON.stringify(cursor)));
  const signature = await crypto.subtle.sign("HMAC", key, textEncoder.encode(CURSOR_DOMAIN + payload));
  return `${payload}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

export async function openCursor(key: BridgeKey, token: string): Promise<ReadCursor | null> {
  if (!isCursorToken(token)) return null;
  const [payload = "", signature = ""] = token.split(".");
  const signatureBytes = base64UrlToBytes(signature);
  const payloadBytes = base64UrlToBytes(payload);
  if (signatureBytes === null || payloadBytes === null) return null;
  const verified = await crypto.subtle.verify(
    "HMAC",
    key,
    isolatedBuffer(signatureBytes),
    textEncoder.encode(CURSOR_DOMAIN + payload),
  );
  if (!verified) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(textDecoder.decode(payloadBytes));
  } catch {
    return null;
  }
  if (!conforms(readCursorV, parsed)) return null;
  const cursor = parsed;
  if (!Number.isSafeInteger(cursor.page) || cursor.page < 0) return null;
  if (cursor.source === "qbo" && (!Number.isSafeInteger(cursor.start) || cursor.start < 1)) return null;
  return cursor;
}

export function utf8Bytes(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function utf8String(bytes: ArrayBuffer): string {
  return textDecoder.decode(bytes);
}
