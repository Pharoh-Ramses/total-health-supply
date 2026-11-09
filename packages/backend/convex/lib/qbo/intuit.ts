import {
  deriveBridgeKey,
  hkdfKey,
  resolveIntuitCredentials,
  type BridgeKey,
  type CompanySummary,
  type IntuitConfigProblem,
  type QboEnvironment,
  type QboItem,
  type RealmId,
} from "./protocol";

export const INTUIT = {
  authorize: "https://appcenter.intuit.com/connect/oauth2",
  token: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
  apiHost: {
    sandbox: "https://sandbox-quickbooks.api.intuit.com",
    production: "https://quickbooks.api.intuit.com",
  },
  scope: "com.intuit.quickbooks.accounting",
  minorVersion: "75",
} as const;

export const ITEM_PAGE = {
  size: 1000,
  requestTimeoutMs: 10_000,
} as const;
const ITEM_FILTER = "FROM Item WHERE Active IN (true, false)";

export type TokenGrant = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  refreshExpiresAt: number;
};
export type IntuitFailure =
  | { kind: "unavailable"; status: number | null; intuitTid: string | null }
  | { kind: "refused"; status: number; error: string | null; intuitTid: string | null };
export type IntuitCall<T> = { kind: "ok"; value: T } | { kind: "credential_rejected"; intuitTid: string | null } | IntuitFailure;
export type AccessGrant = { accessToken: string; realmId: RealmId; environment: QboEnvironment };

const inspectCustom = Symbol.for("nodejs.util.inspect.custom");

export class IntuitApp {
  readonly clientId: string;
  #clientSecret: string;
  #bridgeKey: Promise<BridgeKey> | null = null;
  #vaultKey: Promise<CryptoKey> | null = null;

  private constructor(clientId: string, clientSecret: string) {
    this.clientId = clientId;
    this.#clientSecret = clientSecret;
  }

  static from(clientId: string, clientSecret: string): IntuitApp {
    return new IntuitApp(clientId, clientSecret);
  }

  basicAuthorization(): string {
    const bytes = new TextEncoder().encode(`${this.clientId}:${this.#clientSecret}`);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `Basic ${btoa(binary)}`;
  }

  bridgeKey(): Promise<BridgeKey> {
    this.#bridgeKey ??= deriveBridgeKey(this.clientId, this.#clientSecret);
    return this.#bridgeKey;
  }

  vaultKey(): Promise<CryptoKey> {
    this.#vaultKey ??= hkdfKey(this.#clientSecret, `vault-v1|${this.clientId}`, "aes-gcm");
    return this.#vaultKey;
  }

  toJSON(): { clientId: string } {
    return { clientId: this.clientId };
  }

  [inspectCustom](): { clientId: string } {
    return { clientId: this.clientId };
  }
}

export function intuitAppFromEnv(
  env: { readonly [name: string]: string | undefined },
):
  | { ok: true; app: IntuitApp; environment: QboEnvironment }
  | { ok: false; problem: IntuitConfigProblem; legacyPresent: boolean } {
  const resolved = resolveIntuitCredentials(env);
  if (!resolved.ok) return { ok: false, problem: resolved.problem, legacyPresent: resolved.legacyPresent };
  return { ok: true, app: IntuitApp.from(resolved.clientId, resolved.clientSecret), environment: resolved.environment };
}

export function authorizeUrl(app: IntuitApp, input: { redirectUri: string; state: string }): string {
  const params = new URLSearchParams({
    client_id: app.clientId,
    response_type: "code",
    scope: INTUIT.scope,
    redirect_uri: input.redirectUri,
    state: input.state,
  });
  return `${INTUIT.authorize}?${params.toString()}`;
}

export function exchangeCode(
  app: IntuitApp,
  input: { code: string; redirectUri: string },
  options: { deadline: number },
): Promise<IntuitCall<TokenGrant>> {
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: input.redirectUri,
  });
  return postToken(app, form, options.deadline);
}

export function refreshTokens(
  app: IntuitApp,
  refreshToken: string,
  options: { deadline: number },
): Promise<IntuitCall<TokenGrant>> {
  const form = new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken });
  return postToken(app, form, options.deadline);
}

export async function getCompanyInfo(
  grant: AccessGrant,
  options: { deadline: number },
): Promise<IntuitCall<CompanySummary>> {
  const realm = encodeURIComponent(grant.realmId);
  const called = await getJson(grant, `/companyinfo/${realm}`, options.deadline);
  if (called.kind !== "ok") return called;
  const company = readCompany(called.value.body);
  if (company === null) return { kind: "unavailable", status: 200, intuitTid: called.value.intuitTid };
  return { kind: "ok", value: company };
}

export type Parsed<T> = { kind: "parsed"; value: T } | { kind: "malformed" };

export async function countItems(grant: AccessGrant, options: { deadline: number }): Promise<IntuitCall<Parsed<number>>> {
  const called = await query(grant, `SELECT COUNT(*) ${ITEM_FILTER}`, options.deadline);
  if (called.kind !== "ok") return called;
  return { kind: "ok", value: parsed(readCount(called.value.body)) };
}

export async function readItemPage(
  grant: AccessGrant,
  start: number,
  options: { deadline: number },
): Promise<IntuitCall<Parsed<QboItem[]>>> {
  const called = await query(
    grant,
    `SELECT * ${ITEM_FILTER} ORDERBY Id STARTPOSITION ${start} MAXRESULTS ${ITEM_PAGE.size}`,
    options.deadline,
  );
  if (called.kind !== "ok") return called;
  return { kind: "ok", value: parsed(readItems(called.value.body, start)) };
}

const ADJUSTMENT_TIMEOUT_MS = 20_000;

/**
 * Creates one InventoryAdjustment. The requestid makes a repeat of the same
 * request return Intuit's first answer instead of a second adjustment.
 */
export async function postInventoryAdjustment(
  grant: AccessGrant,
  input: { requestId: string; body: string },
  options: { deadline: number },
): Promise<IntuitCall<{ id: string }>> {
  const host = INTUIT.apiHost[grant.environment];
  const realm = encodeURIComponent(grant.realmId);
  const params = new URLSearchParams({ requestid: input.requestId, minorversion: INTUIT.minorVersion });
  let response: Response;
  try {
    response = await fetch(`${host}/v3/company/${realm}/inventoryadjustment?${params.toString()}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${grant.accessToken}`,
      },
      body: input.body,
      signal: AbortSignal.timeout(Math.max(0, Math.min(options.deadline, Date.now() + ADJUSTMENT_TIMEOUT_MS) - Date.now())),
    });
  } catch {
    return { kind: "unavailable", status: null, intuitTid: null };
  }
  const intuitTid = response.headers.get("intuit_tid");
  if (response.status === 401) return { kind: "credential_rejected", intuitTid };
  if (response.status === 408 || response.status === 429 || response.status >= 500) {
    return { kind: "unavailable", status: response.status, intuitTid };
  }
  const body = await readBody(response);
  const fault = faultCode(body);
  if (response.status !== 200 || fault !== undefined) {
    return { kind: "refused", status: response.status, error: fault ?? null, intuitTid };
  }
  const created = isRecord(body) && isRecord(body.InventoryAdjustment) ? body.InventoryAdjustment.Id : undefined;
  if (typeof created !== "string" || created === "") return { kind: "unavailable", status: response.status, intuitTid };
  return { kind: "ok", value: { id: created } };
}

function parsed<T>(value: T | null): Parsed<T> {
  return value === null ? { kind: "malformed" } : { kind: "parsed", value };
}

type JsonReply = { body: unknown; intuitTid: string | null };

function query(grant: AccessGrant, statement: string, deadline: number): Promise<IntuitCall<JsonReply>> {
  return getJson(
    grant,
    `/query?query=${encodeURIComponent(statement)}&minorversion=${INTUIT.minorVersion}`,
    Math.min(deadline, Date.now() + ITEM_PAGE.requestTimeoutMs),
  );
}

async function getJson(grant: AccessGrant, path: string, deadline: number): Promise<IntuitCall<JsonReply>> {
  const host = INTUIT.apiHost[grant.environment];
  const realm = encodeURIComponent(grant.realmId);
  let response: Response;
  try {
    response = await fetch(`${host}/v3/company/${realm}${path}`, {
      method: "GET",
      headers: { Accept: "application/json", Authorization: `Bearer ${grant.accessToken}` },
      signal: AbortSignal.timeout(Math.max(0, deadline - Date.now())),
    });
  } catch {
    return { kind: "unavailable", status: null, intuitTid: null };
  }
  const intuitTid = response.headers.get("intuit_tid");
  if (response.status === 401) return { kind: "credential_rejected", intuitTid };
  if (response.status === 408 || response.status === 429 || response.status >= 500) {
    return { kind: "unavailable", status: response.status, intuitTid };
  }
  const body = await readBody(response);
  const fault = faultCode(body);
  if (response.status !== 200 || fault !== undefined) {
    return { kind: "refused", status: response.status, error: fault ?? null, intuitTid };
  }
  if (body === undefined) return { kind: "unavailable", status: response.status, intuitTid };
  return { kind: "ok", value: { body, intuitTid } };
}

async function postToken(app: IntuitApp, form: URLSearchParams, deadline: number): Promise<IntuitCall<TokenGrant>> {
  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(INTUIT.token, {
      method: "POST",
      headers: {
        Authorization: app.basicAuthorization(),
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(Math.max(0, deadline - started)),
    });
  } catch {
    return { kind: "unavailable", status: null, intuitTid: null };
  }
  const intuitTid = response.headers.get("intuit_tid");
  const error = await readErrorCode(response);
  if (response.status === 200) {
    const grant = await readGrant(response, started);
    if (grant === null) return { kind: "unavailable", status: response.status, intuitTid };
    return { kind: "ok", value: grant };
  }
  if (response.status === 400 && error === "invalid_grant") return { kind: "credential_rejected", intuitTid };
  if (response.status === 408 || response.status === 429 || response.status >= 500) {
    return { kind: "unavailable", status: response.status, intuitTid };
  }
  if (response.status >= 400 && response.status < 500) {
    return { kind: "refused", status: response.status, error, intuitTid };
  }
  return { kind: "unavailable", status: response.status, intuitTid };
}

async function readErrorCode(response: Response): Promise<string | null> {
  const text = await response.clone().text();
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || !("error" in parsed)) return null;
    return typeof parsed.error === "string" ? parsed.error : null;
  } catch {
    return null;
  }
}

async function readGrant(response: Response, started: number): Promise<TokenGrant | null> {
  try {
    const parsed: unknown = JSON.parse(await response.text());
    if (typeof parsed !== "object" || parsed === null) return null;
    if (!("access_token" in parsed) || !("refresh_token" in parsed)) return null;
    if (!("expires_in" in parsed) || !("x_refresh_token_expires_in" in parsed)) return null;
    const { access_token, refresh_token, expires_in, x_refresh_token_expires_in } = parsed;
    if (typeof access_token !== "string" || typeof refresh_token !== "string") return null;
    if (typeof expires_in !== "number" || typeof x_refresh_token_expires_in !== "number") return null;
    if (access_token.length === 0 || refresh_token.length === 0) return null;
    return {
      accessToken: access_token,
      refreshToken: refresh_token,
      accessExpiresAt: started + expires_in * 1000,
      refreshExpiresAt: started + x_refresh_token_expires_in * 1000,
    };
  } catch {
    return null;
  }
}

function readCompany(parsed: unknown): CompanySummary | null {
  if (!isRecord(parsed) || !isRecord(parsed.CompanyInfo)) return null;
  const info = parsed.CompanyInfo;
  if (typeof info.CompanyName !== "string" || info.CompanyName.length === 0) return null;
  const legalName = typeof info.LegalName === "string" ? info.LegalName : null;
  const country = typeof info.Country === "string" ? info.Country : null;
  return { name: info.CompanyName, legalName, country };
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return JSON.parse(await response.text());
  } catch {
    return undefined;
  }
}

function faultCode(body: unknown): string | null | undefined {
  if (!isRecord(body) || !isRecord(body.Fault)) return undefined;
  const errors = body.Fault.Error;
  const first: unknown = Array.isArray(errors) ? errors[0] : undefined;
  return isRecord(first) && typeof first.code === "string" ? first.code : null;
}

function readCount(body: unknown): number | null {
  if (!isRecord(body) || !isRecord(body.QueryResponse)) return null;
  const total = body.QueryResponse.totalCount;
  return typeof total === "number" && Number.isSafeInteger(total) && total >= 0 ? total : null;
}

function readItems(body: unknown, start: number): QboItem[] | null {
  if (!isRecord(body) || !isRecord(body.QueryResponse)) return null;
  const response = body.QueryResponse;
  if (!("Item" in response)) return [];
  if (!Array.isArray(response.Item) || response.Item.length > ITEM_PAGE.size) return null;
  if (response.Item.length > 0 && response.startPosition !== start) return null;
  const items: QboItem[] = [];
  for (const raw of response.Item) {
    const item = readItem(raw);
    if (item === null) return null;
    items.push(item);
  }
  return items;
}

function readItem(raw: unknown): QboItem | null {
  if (!isRecord(raw)) return null;
  const { Id, Name, FullyQualifiedName, Sku, Type, Active, TrackQtyOnHand, QtyOnHand } = raw;
  if (typeof Id !== "string" || !/^\d{1,20}$/.test(Id)) return null;
  if (typeof Name !== "string" || typeof Type !== "string") return null;
  if (FullyQualifiedName !== undefined && typeof FullyQualifiedName !== "string") return null;
  if (Sku !== undefined && Sku !== null && typeof Sku !== "string") return null;
  if (Active !== undefined && typeof Active !== "boolean") return null;
  if (TrackQtyOnHand !== undefined && typeof TrackQtyOnHand !== "boolean") return null;
  if (QtyOnHand !== undefined && QtyOnHand !== null && (typeof QtyOnHand !== "number" || !Number.isFinite(QtyOnHand))) {
    return null;
  }
  return {
    id: Id,
    name: Name,
    fullName: FullyQualifiedName ?? Name,
    sku: typeof Sku === "string" && Sku.trim() !== "" ? Sku : null,
    type: Type,
    active: Active ?? true,
    trackQtyOnHand: TrackQtyOnHand ?? false,
    qtyOnHand: QtyOnHand ?? null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
