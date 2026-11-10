import type { FunctionReturnType } from "convex/server";

import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import {
  ITEM_PAGE,
  countItems,
  exchangeCode,
  getCompanyInfo,
  intuitAppFromEnv,
  postInventoryAdjustment,
  readItemPage,
  refreshTokens,
  authorizeUrl,
  type AccessGrant,
  type IntuitApp,
  type IntuitCall,
  type IntuitFailure,
} from "./lib/qbo/intuit";
import { LEASE_MS, statusOf, type AccessDecision, type Attempt, type Evidence } from "./lib/qbo/model";
import {
  QBO_SIGNATURE_HEADER,
  READ_CATALOG_PAGE_SIZE,
  READ_PAGE_BYTE_BUDGET,
  READ_PAGE_LIMIT,
  READ_TTL_MS,
  assertNoCredentialKeys,
  bytesToBase64Url,
  isRealmId,
  openCursor,
  openEnvelope,
  sealCursor,
  sha256Base64Url,
  utf8Bytes,
  type BridgeActor,
  type BridgeKey,
  type BridgeReplies,
  type CallbackInput,
  type CheckObservation,
  type CheckOutcome,
  type QboEnvironment,
  type QboItem,
  type ReadBinding,
  type ReadCursor,
  type ReadPage,
  type ReadStart,
  type ReadStop,
  type ReconnectReason,
} from "./lib/qbo/protocol";
import { sameSaveKey } from "./lib/qbo/saved";
import type { PostOutcome } from "./lib/qboStock";
import { vaultFor, type SealBinding } from "./lib/qbo/vault";

const EXCHANGE_BUDGET_MS = 15_000;
const CHECK_BUDGET_MS = 15_000;
const WAIT_FLOOR_MS = 100;
const WAIT_CEILING_MS = 1_000;
const GIVE_UP_MARGIN_MS = 5_000;
const COUNT_BUDGET_MS = 15_000;
const ITEM_PAGE_BUDGET_MS = 25_000;

export type AccessResult<T> =
  | { kind: "not_connected" }
  | { kind: "reconnect_required"; reason: ReconnectReason }
  | { kind: "refresh_failed"; failure: IntuitFailure; generation: number }
  | { kind: "called"; generation: number; result: Exclude<IntuitCall<T>, { kind: "credential_rejected" }> }
  | { kind: "busy" }
  | { kind: "environment_changed" };

export const handle = httpAction(async (ctx, request) => {
  const loaded = intuitAppFromEnv(process.env);
  if (!loaded.ok) {
    return jsonReply(503, { error: "missing_config", problem: loaded.problem, legacyPresent: loaded.legacyPresent });
  }
  let op = "unknown";
  try {
    const rawBody = await request.text();
    const opened = await openEnvelope(
      await loaded.app.bridgeKey(),
      rawBody,
      request.headers.get(QBO_SIGNATURE_HEADER),
      Date.now(),
    );
    if (!opened.ok) return jsonReply(401, { error: opened.reason });
    const actor = opened.envelope.actor;
    const body = opened.envelope.request;
    op = body.op;
    if ("environment" in body && body.environment !== loaded.environment) {
      return jsonReply(409, { error: "environment_mismatch", configured: loaded.environment });
    }
    switch (body.op) {
      case "begin": {
        const reply = await begin(ctx, loaded.app, actor, body, {
          requestHash: await sha256Base64Url(rawBody),
          issuedAt: opened.envelope.issuedAt,
        });
        return reply === null ? jsonReply(409, { error: "replayed" }) : jsonReply(200, reply);
      }
      case "complete":
        return jsonReply(200, await complete(ctx, loaded.app, actor, body.callback));
      case "status":
        return jsonReply(200, await status(ctx, actor));
      case "check":
        return jsonReply(200, await check(ctx, loaded.app, actor, body.environment));
      case "inventory_start":
        return jsonReply(200, { start: await inventoryStart(ctx, loaded.app, actor, body.environment) });
      case "inventory_saved":
        return jsonReply(200, { start: await inventorySaved(ctx, loaded.app, actor, body.environment) });
      case "inventory_page":
        return jsonReply(200, { page: await inventoryPage(ctx, loaded.app, actor, body.environment, body.cursor) });
    }
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    console.error("[qbo] bridge op failed", op, name);
    return jsonReply(500, { error: "internal" });
  }
});

function jsonReply(status: number, body: unknown): Response {
  assertNoCredentialKeys(body);
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

async function begin(
  ctx: ActionCtx,
  app: IntuitApp,
  actor: BridgeActor,
  request: { environment: QboEnvironment; redirectUri: string },
  envelope: { requestHash: string; issuedAt: number },
): Promise<BridgeReplies["begin"] | null> {
  const state = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const accepted = await ctx.runMutation(internal.qboConnection.openAuthorization, {
    ...envelope,
    stateHash: await sha256Base64Url(state),
    orgId: actor.orgId,
    userId: actor.userId,
    environment: request.environment,
    redirectUri: request.redirectUri,
  });
  if (!accepted) return null;
  return { authorizeUrl: authorizeUrl(app, { redirectUri: request.redirectUri, state }) };
}

async function complete(
  ctx: ActionCtx,
  app: IntuitApp,
  actor: BridgeActor,
  callback: CallbackInput,
): Promise<BridgeReplies["complete"]> {
  if (callback.state === null) return { outcome: "malformed_callback" };
  const verdict = await ctx.runMutation(internal.qboConnection.consumeAuthorization, {
    stateHash: await sha256Base64Url(callback.state),
    orgId: actor.orgId,
    userId: actor.userId,
  });
  if (verdict.kind === "rejected") {
    return { outcome: verdict.reason === "expired" ? "state_expired" : "state_invalid" };
  }
  if (callback.kind === "malformed") return { outcome: "malformed_callback" };
  if (callback.kind === "declined") {
    return { outcome: callback.error === "invalid_scope" ? "invalid_scope" : "declined" };
  }
  const exchanged = await exchangeCode(
    app,
    { code: callback.code, redirectUri: verdict.redirectUri },
    { deadline: Date.now() + EXCHANGE_BUDGET_MS },
  );
  if (exchanged.kind === "credential_rejected") return { outcome: "code_rejected" };
  if (exchanged.kind === "refused") return { outcome: "client_rejected" };
  if (exchanged.kind !== "ok") return { outcome: "provider_unavailable" };
  const binding = { orgId: actor.orgId, realmId: callback.realmId, environment: verdict.environment };
  const sealed = await vaultFor(app).seal(
    { accessToken: exchanged.value.accessToken, refreshToken: exchanged.value.refreshToken },
    binding,
  );
  await ctx.runMutation(internal.qboConnection.storeGrant, {
    orgId: actor.orgId,
    userId: actor.userId,
    environment: verdict.environment,
    realmId: callback.realmId,
    tokens: {
      sealed,
      accessExpiresAt: exchanged.value.accessExpiresAt,
      refreshExpiresAt: exchanged.value.refreshExpiresAt,
    },
  });
  try {
    const checked = await runCheck(ctx, app, actor.orgId, {
      retryRejected: false,
      environment: verdict.environment,
    });
    return { outcome: checked === "check_ok" ? "connected" : "connected_unverified" };
  } catch (error) {
    const name = error instanceof Error ? error.name : "Error";
    console.error("[qbo] company check failed", name);
    return { outcome: "connected_unverified" };
  }
}

async function status(ctx: ActionCtx, actor: BridgeActor): Promise<BridgeReplies["status"]> {
  const snapshot = await ctx.runQuery(internal.qboConnection.snapshot, { orgId: actor.orgId });
  return { status: statusOf(snapshot, Date.now()) };
}

async function check(
  ctx: ActionCtx,
  app: IntuitApp,
  actor: BridgeActor,
  environment: QboEnvironment,
): Promise<BridgeReplies["check"]> {
  return {
    outcome: await runCheck(ctx, app, actor.orgId, { retryRejected: true, environment }),
  };
}

async function runCheck(
  ctx: ActionCtx,
  app: IntuitApp,
  orgId: string,
  policy: { retryRejected: boolean; environment: QboEnvironment },
): Promise<CheckOutcome> {
  const result = await withAccessToken(
    ctx,
    app,
    orgId,
    (grant) => getCompanyInfo(grant, { deadline: Date.now() + CHECK_BUDGET_MS }),
    policy,
  );
  if (result.kind === "environment_changed") return "environment_changed";
  if (result.kind === "not_connected") return "not_connected";
  if (result.kind === "reconnect_required") return "reconnect_required";
  if (result.kind === "busy") return "check_unavailable";
  if (result.kind === "refresh_failed") {
    await ctx.runMutation(internal.qboConnection.recordCheck, {
      orgId,
      generation: result.generation,
      observation: observationFromFailure(result.failure, "token", Date.now()),
      company: null,
    });
    return result.failure.kind === "refused" ? "check_refused" : "check_unavailable";
  }
  const called = result.result;
  if (called.kind === "ok") {
    await ctx.runMutation(internal.qboConnection.recordCheck, {
      orgId,
      generation: result.generation,
      observation: { kind: "ok", at: Date.now() },
      company: called.value,
    });
    return "check_ok";
  }
  await ctx.runMutation(internal.qboConnection.recordCheck, {
    orgId,
    generation: result.generation,
    observation: observationFromFailure(called, "api", Date.now()),
    company: null,
  });
  return called.kind === "refused" ? "check_refused" : "check_unavailable";
}

async function inventoryStart(
  ctx: ActionCtx,
  app: IntuitApp,
  actor: BridgeActor,
  environment: QboEnvironment,
): Promise<ReadStart> {
  const result = await withAccessToken(
    ctx,
    app,
    actor.orgId,
    async (grant) => {
      const counted = await countItems(grant, { deadline: Date.now() + COUNT_BUDGET_MS });
      if (counted.kind !== "ok") return counted;
      return { kind: "ok", value: { counted: counted.value, realmId: grant.realmId } };
    },
    { retryRejected: false, environment },
  );
  const called = accessValue(result);
  if (called.kind !== "ok") return { kind: "stopped", stop: called };
  const { counted, realmId } = called.value;
  if (counted.kind === "malformed") return { kind: "stopped", stop: { kind: "malformed_response", page: null } };
  const snapshot = await ctx.runQuery(internal.qboConnection.snapshot, { orgId: actor.orgId });
  if (snapshot === null || snapshot.realmId !== realmId || snapshot.environment !== environment) {
    return { kind: "stopped", stop: { kind: "connection_changed" } };
  }
  const read = readBinding(actor, environment, realmId);
  const companyName = snapshot.company?.name ?? null;
  const saveId = await ctx.runMutation(internal.qboSaved.begin, {
    orgId: actor.orgId,
    environment,
    realmId,
    companyName,
    countAtStart: counted.value,
    startedAt: read.startedAt,
    expiresAt: read.expiresAt,
  });
  const key = await app.bridgeKey();
  return {
    kind: "started",
    environment,
    realmId,
    companyName,
    startedAt: read.startedAt,
    expiresAt: read.expiresAt,
    qboCount: counted.value,
    qboSource: { kind: "refresh" },
    cursors: {
      ...(await catalogCursors(key, read)),
      qbo: await sealCursor(key, { read, source: "qbo", page: 0, start: 1, saveId }),
    },
  };
}

async function inventorySaved(
  ctx: ActionCtx,
  app: IntuitApp,
  actor: BridgeActor,
  environment: QboEnvironment,
): Promise<ReadStart> {
  const snapshot = await ctx.runQuery(internal.qboConnection.snapshot, { orgId: actor.orgId });
  if (snapshot === null) return { kind: "stopped", stop: { kind: "not_connected" } };
  if (snapshot.environment !== environment) return { kind: "stopped", stop: { kind: "environment_changed" } };
  const save = await ctx.runQuery(internal.qboSaved.current, {
    orgId: actor.orgId,
    environment,
    realmId: snapshot.realmId,
  });
  if (save === null || save.finishedAt === null) return { kind: "stopped", stop: { kind: "no_saved_read" } };
  const read = readBinding(actor, environment, snapshot.realmId);
  const key = await app.bridgeKey();
  return {
    kind: "started",
    environment,
    realmId: snapshot.realmId,
    companyName: snapshot.company?.name ?? save.companyName,
    startedAt: read.startedAt,
    expiresAt: read.expiresAt,
    qboCount: save.itemCount,
    qboSource: { kind: "saved", finishedAt: save.finishedAt },
    cursors: {
      ...(await catalogCursors(key, read)),
      qbo: await sealCursor(key, { read, source: "qbo_saved", page: 0, saveId: save.saveId }),
    },
  };
}

function readBinding(actor: BridgeActor, environment: QboEnvironment, realmId: string): ReadBinding {
  const startedAt = Date.now();
  return { userId: actor.userId, orgId: actor.orgId, environment, realmId, startedAt, expiresAt: startedAt + READ_TTL_MS };
}

async function catalogCursors(key: BridgeKey, read: ReadBinding): Promise<{ levels: string; skus: string }> {
  return {
    levels: await sealCursor(key, { read, source: "levels", page: 0, after: null }),
    skus: await sealCursor(key, { read, source: "skus", page: 0, after: null }),
  };
}

async function inventoryPage(
  ctx: ActionCtx,
  app: IntuitApp,
  actor: BridgeActor,
  environment: QboEnvironment,
  token: string,
): Promise<ReadPage> {
  const key = await app.bridgeKey();
  const cursor = await openCursor(key, token);
  if (cursor === null || !boundTo(cursor.read, actor, environment)) {
    return { kind: "stopped", stop: { kind: "bad_cursor" } };
  }
  if (Date.now() >= cursor.read.expiresAt) return { kind: "stopped", stop: { kind: "expired" } };
  if (cursor.page >= READ_PAGE_LIMIT) {
    const source = cursor.source === "qbo_saved" ? "qbo" : cursor.source;
    return { kind: "stopped", stop: { kind: "page_limit", source, limit: READ_PAGE_LIMIT } };
  }
  if (!(await sameReadCompany(ctx, cursor.read))) {
    return { kind: "stopped", stop: { kind: "connection_changed" } };
  }
  const page = await boundInventoryPage(ctx, app, key, cursor);
  if (page.kind !== "stopped" && !(await sameReadCompany(ctx, cursor.read))) {
    return { kind: "stopped", stop: { kind: "connection_changed" } };
  }
  return page;
}

async function sameReadCompany(ctx: ActionCtx, read: ReadBinding): Promise<boolean> {
  const snapshot = await ctx.runQuery(internal.qboConnection.snapshot, { orgId: read.orgId });
  return snapshot !== null && snapshot.realmId === read.realmId && snapshot.environment === read.environment;
}

async function boundInventoryPage(
  ctx: ActionCtx,
  app: IntuitApp,
  key: BridgeKey,
  cursor: ReadCursor,
): Promise<ReadPage> {
  if (cursor.source === "qbo") return refreshPage(ctx, app, key, cursor);
  if (cursor.source === "qbo_saved") return savedPage(ctx, key, cursor);
  if (cursor.source === "levels") {
    const read = await catalogRows(cursor, (numItems) =>
      ctx.runQuery(internal.qboCatalog.levelPage, { after: cursor.after, numItems }),
    );
    if (read.kind === "stopped") return read;
    return { kind: "levels", page: cursor.page, rows: read.rows, next: await nextCatalogCursor(key, cursor, read.next) };
  }
  const read = await catalogRows(cursor, (numItems) =>
    ctx.runQuery(internal.qboCatalog.skuPage, { after: cursor.after, numItems }),
  );
  if (read.kind === "stopped") return read;
  return { kind: "skus", page: cursor.page, rows: read.rows, next: await nextCatalogCursor(key, cursor, read.next) };
}

function boundTo(read: ReadBinding, actor: BridgeActor, environment: QboEnvironment): boolean {
  return read.userId === actor.userId && read.orgId === actor.orgId && read.environment === environment;
}

type CatalogCursor = Extract<ReadCursor, { source: "levels" | "skus" }>;

async function catalogRows<Row>(
  cursor: CatalogCursor,
  query: (numItems: number) => Promise<{ kind: "page"; rows: Row[]; next: string | null } | { kind: "split" }>,
): Promise<{ kind: "rows"; rows: Row[]; next: string | null } | Extract<ReadPage, { kind: "stopped" }>> {
  for (let numItems = READ_CATALOG_PAGE_SIZE; numItems >= 1; numItems = Math.floor(numItems / 2)) {
    let result: Awaited<ReturnType<typeof query>>;
    try {
      result = await query(numItems);
    } catch (error) {
      console.error("[qbo] catalog page failed", cursor.source, error instanceof Error ? error.name : "Error");
      return { kind: "stopped", stop: { kind: "catalog_unavailable", source: cursor.source } };
    }
    if (result.kind === "page" && jsonBytes(result.rows) <= READ_PAGE_BYTE_BUDGET) {
      return { kind: "rows", rows: result.rows, next: result.next };
    }
  }
  return { kind: "stopped", stop: { kind: "page_too_large", source: cursor.source, page: cursor.page } };
}

function nextCatalogCursor(key: BridgeKey, cursor: CatalogCursor, after: string | null): Promise<string> | null {
  return after === null ? null : sealCursor(key, { ...cursor, page: cursor.page + 1, after });
}

type RefreshCursor = Extract<ReadCursor, { source: "qbo" }>;
type SaveHeader = NonNullable<Awaited<ReturnType<typeof loadSave>>>;

function loadSave(ctx: ActionCtx, saveId: string) {
  return ctx.runQuery(internal.qboSaved.header, { saveId });
}

async function refreshPage(ctx: ActionCtx, app: IntuitApp, key: BridgeKey, cursor: RefreshCursor): Promise<ReadPage> {
  const save = await loadSave(ctx, cursor.saveId);
  if (save === null || !sameSaveKey(save, cursor.read)) return { kind: "stopped", stop: { kind: "bad_cursor" } };
  if (save.status === "failed") return refusedPage("closed");
  if (cursor.page < save.pageCount) return storedPage(ctx, key, cursor, save);
  if (save.status !== "open") return refusedPage("closed");
  if (cursor.page !== save.pageCount || cursor.start !== save.nextStart) return refusedPage("out_of_order");
  const page = await itemPage(ctx, app, key, cursor);
  if (page.kind !== "qbo" && page.kind !== "qbo_last") return page;
  const committed = await ctx.runMutation(internal.qboSaved.commit, {
    saveId: save.saveId,
    orgId: cursor.read.orgId,
    page: cursor.page,
    start: cursor.start,
    items: page.items,
    countAtEnd: page.kind === "qbo_last" ? page.countAtEnd : null,
  });
  if (committed.kind === "committed") return page;
  if (committed.kind === "refused") return refusedPage(committed.reason);
  const latest = await loadSave(ctx, cursor.saveId);
  return latest === null ? refusedPage("closed") : storedPage(ctx, key, cursor, latest);
}

async function savedPage(
  ctx: ActionCtx,
  key: BridgeKey,
  cursor: Extract<ReadCursor, { source: "qbo_saved" }>,
): Promise<ReadPage> {
  const save = await loadSave(ctx, cursor.saveId);
  const viewable = save !== null && (save.status === "current" || save.status === "retained");
  if (!viewable || !sameSaveKey(save, cursor.read) || cursor.page >= save.pageCount) {
    return { kind: "stopped", stop: { kind: "saved_unavailable" } };
  }
  return storedPage(ctx, key, cursor, save);
}

async function storedPage(
  ctx: ActionCtx,
  key: BridgeKey,
  cursor: Extract<ReadCursor, { source: "qbo" | "qbo_saved" }>,
  save: SaveHeader,
): Promise<ReadPage> {
  const items = await ctx.runQuery(internal.qboSaved.page, { saveId: save.saveId, page: cursor.page });
  const last = save.status !== "open" && cursor.page === save.pageCount - 1;
  if (last) return { kind: "qbo_last", page: cursor.page, items, countAtEnd: save.itemCount };
  const next =
    cursor.source === "qbo"
      ? await sealCursor(key, { ...cursor, page: cursor.page + 1, start: cursor.start + items.length })
      : await sealCursor(key, { ...cursor, page: cursor.page + 1 });
  return { kind: "qbo", page: cursor.page, items, next };
}

function refusedPage(reason: "duplicate_id" | "count_mismatch" | "out_of_order" | "closed"): ReadPage {
  return { kind: "stopped", stop: { kind: "save_refused", reason } };
}

type ItemRead =
  | { kind: "more"; items: QboItem[] }
  | { kind: "last"; items: QboItem[]; countAtEnd: number }
  | { kind: "malformed"; page: number | null }
  | { kind: "too_large" }
  | { kind: "connection_changed" };

async function itemPage(
  ctx: ActionCtx,
  app: IntuitApp,
  key: BridgeKey,
  cursor: RefreshCursor,
): Promise<ReadPage> {
  const result = await withAccessToken(
    ctx,
    app,
    cursor.read.orgId,
    async (grant): Promise<IntuitCall<ItemRead>> => {
      if (grant.realmId !== cursor.read.realmId || grant.environment !== cursor.read.environment) {
        return { kind: "ok", value: { kind: "connection_changed" } };
      }
      const deadline = Date.now() + ITEM_PAGE_BUDGET_MS;
      const fetched = await readItemPage(grant, cursor.start, { deadline });
      if (fetched.kind !== "ok") return fetched;
      if (fetched.value.kind === "malformed") return { kind: "ok", value: { kind: "malformed", page: cursor.page } };
      const items = fetched.value.value;
      const kept = withinByteBudget(items);
      if (kept.length === 0 && items.length > 0) return { kind: "ok", value: { kind: "too_large" } };
      if (kept.length < items.length || items.length === ITEM_PAGE.size) {
        return { kind: "ok", value: { kind: "more", items: kept } };
      }
      const counted = await countItems(grant, { deadline });
      if (counted.kind !== "ok") return counted;
      if (counted.value.kind === "malformed") return { kind: "ok", value: { kind: "malformed", page: null } };
      return { kind: "ok", value: { kind: "last", items, countAtEnd: counted.value.value } };
    },
    { retryRejected: false, environment: cursor.read.environment },
  );
  const called = accessValue(result);
  if (called.kind !== "ok") return { kind: "stopped", stop: called };
  const read = called.value;
  switch (read.kind) {
    case "connection_changed":
      return { kind: "stopped", stop: { kind: "connection_changed" } };
    case "malformed":
      return { kind: "stopped", stop: { kind: "malformed_response", page: read.page } };
    case "too_large":
      return { kind: "stopped", stop: { kind: "page_too_large", source: "qbo", page: cursor.page } };
    case "more": {
      const next = await sealCursor(key, { ...cursor, page: cursor.page + 1, start: cursor.start + read.items.length });
      return { kind: "qbo", page: cursor.page, items: read.items, next };
    }
    case "last":
      return { kind: "qbo_last", page: cursor.page, items: read.items, countAtEnd: read.countAtEnd };
  }
}

function withinByteBudget(items: QboItem[]): QboItem[] {
  let bytes = 2;
  for (let index = 0; index < items.length; index += 1) {
    bytes += jsonBytes(items[index]) + 1;
    if (bytes > READ_PAGE_BYTE_BUDGET) return items.slice(0, index);
  }
  return items;
}

function jsonBytes(value: unknown): number {
  return utf8Bytes(JSON.stringify(value)).length;
}

function accessValue<T>(result: AccessResult<T>): { kind: "ok"; value: T } | ReadStop {
  switch (result.kind) {
    case "not_connected":
    case "environment_changed":
    case "busy":
      return { kind: result.kind };
    case "reconnect_required":
      return { kind: "reconnect_required", reason: result.reason };
    case "refresh_failed":
      return providerFailed("token", result.failure);
    case "called":
      return result.result.kind === "ok" ? result.result : providerFailed("api", result.result);
  }
}

function providerFailed(stage: "token" | "api", failure: IntuitFailure): ReadStop {
  return {
    kind: "provider_failed",
    stage,
    failure: failure.kind,
    status: failure.status,
    faultCode: failure.kind === "refused" ? failure.error : null,
    intuitTid: failure.intuitTid,
  };
}

function observationFromFailure(
  failure: IntuitFailure,
  stage: "token" | "api",
  at: number,
): CheckObservation {
  if (failure.kind === "refused") {
    return { kind: "refused", at, stage, status: failure.status, intuitTid: failure.intuitTid };
  }
  return { kind: "unavailable", at, stage, status: failure.status, intuitTid: failure.intuitTid };
}

export async function withAccessToken<T>(
  ctx: ActionCtx,
  app: IntuitApp,
  orgId: string,
  call: (grant: AccessGrant) => Promise<IntuitCall<T>>,
  policy: { retryRejected: boolean; environment: QboEnvironment },
): Promise<AccessResult<T>> {
  const vault = vaultFor(app);
  const giveUpAt = Date.now() + LEASE_MS + GIVE_UP_MARGIN_MS;
  let after401: number | null = null;
  let retryRejected = policy.retryRejected;
  while (Date.now() < giveUpAt) {
    const decision: AccessDecision = await ctx.runMutation(internal.qboConnection.acquireAccess, {
      orgId,
      environment: policy.environment,
      leaseId: crypto.randomUUID(),
      after401Generation: after401,
      retryRejected,
    });
    if (decision.kind === "environment_changed" || decision.kind === "not_connected" || decision.kind === "reconnect_required") return decision;
    if (decision.kind === "wait") {
      await sleep(Math.min(WAIT_CEILING_MS, Math.max(WAIT_FLOOR_MS, decision.until - Date.now())));
      continue;
    }
    const attempt: Attempt = {
      generation: decision.generation,
      leaseId: decision.kind === "refresh" ? decision.leaseId : null,
    };
    if (!isRealmId(decision.realmId)) {
      await settleEvidence(ctx, orgId, attempt, { kind: "unreadable" });
      return { kind: "reconnect_required", reason: "unreadable" };
    }
    const binding: SealBinding = {
      orgId,
      realmId: decision.realmId,
      environment: decision.environment,
    };
    const pair = await vault.open(decision.sealed, binding);
    if (pair === null) {
      await settleEvidence(ctx, orgId, attempt, { kind: "unreadable" });
      return { kind: "reconnect_required", reason: "unreadable" };
    }
    if (decision.kind === "use") {
      const called = await call({
        accessToken: pair.accessToken,
        realmId: decision.realmId,
        environment: decision.environment,
      });
      if (called.kind !== "credential_rejected") return { kind: "called", generation: decision.generation, result: called };
      if (after401 === null) {
        after401 = decision.generation;
        continue;
      }
      await settleEvidence(ctx, orgId, attempt, { kind: "access_rejected" });
      return { kind: "reconnect_required", reason: "access_rejected" };
    }
    const refreshed = await refreshTokens(app, pair.refreshToken, { deadline: decision.deadline });
    const evidence = await evidenceFromRefresh(vault, binding, refreshed);
    const verdict = await settleEvidence(ctx, orgId, attempt, evidence);
    if (refreshed.kind === "unavailable" || refreshed.kind === "refused") {
      return { kind: "refresh_failed", generation: decision.generation, failure: refreshed };
    }
    if (refreshed.kind === "credential_rejected") {
      if (verdict === "applied") return { kind: "reconnect_required", reason: "refresh_rejected" };
      retryRejected = false;
      continue;
    }
  }
  return { kind: "busy" };
}

const ADJUSTMENT_BUDGET_MS = 25_000;

/**
 * Posts one stock job's frozen InventoryAdjustment through the stored
 * connection. It refuses before any request when the connected company is not
 * the one the job was built for.
 */
export async function postStockAdjustment(
  ctx: ActionCtx,
  input: { orgId: string; environment: QboEnvironment; realmId: string; requestId: string; body: string },
): Promise<PostOutcome> {
  const loaded = intuitAppFromEnv(process.env);
  if (!loaded.ok) return { kind: "not_connected" };
  if (loaded.environment !== input.environment) return { kind: "company_changed" };
  const deadline = Date.now() + ADJUSTMENT_BUDGET_MS;
  const result = await withAccessToken(
    ctx,
    loaded.app,
    input.orgId,
    async (grant): Promise<IntuitCall<{ kind: "posted"; id: string } | { kind: "company_changed" }>> => {
      if (grant.realmId !== input.realmId || grant.environment !== input.environment) {
        return { kind: "ok", value: { kind: "company_changed" } };
      }
      const posted = await postInventoryAdjustment(grant, { requestId: input.requestId, body: input.body }, { deadline });
      return posted.kind === "ok" ? { kind: "ok", value: { kind: "posted", id: posted.value.id } } : posted;
    },
    { retryRejected: false, environment: input.environment },
  );
  switch (result.kind) {
    case "not_connected":
    case "reconnect_required":
      return { kind: "not_connected" };
    case "environment_changed":
      return { kind: "company_changed" };
    case "refresh_failed":
    case "busy":
      return { kind: "deferred", message: "QuickBooks sign-in could not be refreshed. Nothing was sent." };
    case "called": {
      const call = result.result;
      if (call.kind === "ok") {
        return call.value.kind === "posted" ? { kind: "posted", qboTxnId: call.value.id } : { kind: "company_changed" };
      }
      if (call.kind === "refused") return { kind: "rejected", fault: `QuickBooks ${call.status}${call.error ? ` ${call.error}` : ""}` };
      return { kind: "ambiguous", message: `QuickBooks did not answer clearly${call.status ? ` (${call.status})` : ""}.` };
    }
  }
}

const SYNC_PAGE_BUDGET_MS = 25_000;

/** Where a scheduled item read stands. It names a saved read, the same record the comparison page writes. */
export type ItemReadCursor = { saveId: FunctionReturnType<typeof internal.qboSaved.begin>; orgId: string; environment: QboEnvironment; realmId: string; page: number; start: number };
type Failed = { kind: "failed"; message: string };

/** Counts the connected company's items and opens a saved read for a scheduled sync. */
export async function beginItemRead(
  ctx: ActionCtx,
  org: { orgId: string; environment: QboEnvironment; realmId: string; companyName: string | null },
): Promise<{ kind: "ok"; cursor: ItemReadCursor } | Failed> {
  const loaded = intuitAppFromEnv(process.env);
  if (!loaded.ok) return { kind: "failed", message: "The QuickBooks keys or INTUIT_ENVIRONMENT are not set on this Convex deployment." };
  if (org.environment !== loaded.environment) {
    return { kind: "failed", message: `The saved connection is ${org.environment}, but this deployment is set to ${loaded.environment}.` };
  }
  const counted = await syncCall(ctx, loaded.app, org.orgId, org.environment, (grant) =>
    countItems(grant, { deadline: Date.now() + SYNC_PAGE_BUDGET_MS }),
  );
  if (counted.kind === "failed") return counted;
  if (counted.value.kind === "malformed") return { kind: "failed", message: "QuickBooks sent an item count this app could not read." };
  const startedAt = Date.now();
  const saveId = await ctx.runMutation(internal.qboSaved.begin, {
    ...org,
    countAtStart: counted.value.value,
    startedAt,
    expiresAt: startedAt + READ_TTL_MS,
  });
  return { kind: "ok", cursor: { saveId, orgId: org.orgId, environment: org.environment, realmId: org.realmId, page: 0, start: 1 } };
}

type SyncPage = { kind: "moved" } | { kind: "malformed" } | { kind: "items"; items: QboItem[]; countAtEnd: number | null };

/** Reads one page of items at the cursor. The last page also carries a fresh count, which the save checks. */
export async function readItemRange(
  ctx: ActionCtx,
  cursor: ItemReadCursor,
): Promise<{ kind: "ok"; items: QboItem[]; countAtEnd: number | null } | Failed> {
  const loaded = intuitAppFromEnv(process.env);
  if (!loaded.ok) return { kind: "failed", message: "The QuickBooks keys or INTUIT_ENVIRONMENT are not set on this Convex deployment." };
  const read = await syncCall<SyncPage>(ctx, loaded.app, cursor.orgId, cursor.environment, async (grant): Promise<IntuitCall<SyncPage>> => {
    if (grant.realmId !== cursor.realmId) return { kind: "ok", value: { kind: "moved" } };
    const deadline = Date.now() + SYNC_PAGE_BUDGET_MS;
    const page = await readItemPage(grant, cursor.start, { deadline });
    if (page.kind !== "ok") return page;
    if (page.value.kind === "malformed") return { kind: "ok", value: { kind: "malformed" } };
    const items = page.value.value;
    if (items.length === ITEM_PAGE.size) return { kind: "ok", value: { kind: "items", items, countAtEnd: null } };
    const counted = await countItems(grant, { deadline });
    if (counted.kind !== "ok") return counted;
    if (counted.value.kind === "malformed") return { kind: "ok", value: { kind: "malformed" } };
    return { kind: "ok", value: { kind: "items", items, countAtEnd: counted.value.value } };
  });
  if (read.kind === "failed") return read;
  if (read.value.kind === "moved") return { kind: "failed", message: "The QuickBooks connection moved to another company during the read." };
  if (read.value.kind === "malformed") return { kind: "failed", message: `QuickBooks sent page ${cursor.page + 1} in a shape this app could not read.` };
  return { kind: "ok", items: read.value.items, countAtEnd: read.value.countAtEnd };
}

async function syncCall<T>(
  ctx: ActionCtx,
  app: IntuitApp,
  orgId: string,
  environment: QboEnvironment,
  run: (grant: AccessGrant) => Promise<IntuitCall<T>>,
): Promise<{ kind: "ok"; value: T } | Failed> {
  const result = await withAccessToken(ctx, app, orgId, run, { retryRejected: false, environment });
  switch (result.kind) {
    case "called":
      if (result.result.kind === "ok") return { kind: "ok", value: result.result.value };
      return { kind: "failed", message: `Intuit ${result.result.kind} (HTTP ${result.result.status ?? "none"}).` };
    case "not_connected":
      return { kind: "failed", message: "QuickBooks is not connected on this deployment." };
    case "reconnect_required":
      return { kind: "failed", message: `QuickBooks needs to be reconnected (${result.reason.replace("_", " ")}).` };
    case "refresh_failed":
      return { kind: "failed", message: `Intuit refused the token refresh (HTTP ${result.failure.status ?? "none"}).` };
    case "busy":
      return { kind: "failed", message: "Another QuickBooks request held the connection. The next run retries." };
    case "environment_changed":
      return { kind: "failed", message: "The QuickBooks connection belongs to another environment." };
  }
}

async function evidenceFromRefresh(
  vault: ReturnType<typeof vaultFor>,
  binding: SealBinding,
  refreshed: IntuitCall<{ accessToken: string; refreshToken: string; accessExpiresAt: number; refreshExpiresAt: number }>,
): Promise<Evidence> {
  if (refreshed.kind === "credential_rejected") return { kind: "refresh_rejected" };
  if (refreshed.kind !== "ok") return { kind: "refresh_unavailable" };
  const sealed = await vault.seal(
    { accessToken: refreshed.value.accessToken, refreshToken: refreshed.value.refreshToken },
    binding,
  );
  return {
    kind: "rotated",
    tokens: {
      sealed,
      accessExpiresAt: refreshed.value.accessExpiresAt,
      refreshExpiresAt: refreshed.value.refreshExpiresAt,
    },
  };
}

function settleEvidence(ctx: ActionCtx, orgId: string, attempt: Attempt, evidence: Evidence) {
  return ctx.runMutation(internal.qboConnection.settleAttempt, { orgId, attempt, evidence });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
