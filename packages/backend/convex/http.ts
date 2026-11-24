import { httpRouter, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";

import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { STOREFRONT_COMMANDS, WMS_COMMANDS } from "../commands";
import {
  INTAKE_BODY_LIMIT,
  INTAKE_CAPACITY,
  INTAKE_HOURLY_LIMIT,
  INTAKE_MAX_BUCKETS,
  parseAttemptId,
  parseRateKey,
} from "./intakePayload";
import {
  parseApiOrderPayload,
  sha256Hex,
  type ClientApiScope,
} from "./lib/clientApi";
import { QBO_BRIDGE_PATH } from "./lib/qbo/protocol";
import { wooSignatureMatches } from "./lib/woo";
import { handle } from "./qboBridge";
import { validWebhookSignature, webhookPayment } from "./lib/recurringSquare";

const http = httpRouter();

http.route({
  path: "/square/recurring-payments", method: "POST",
  handler: httpAction(async (ctx, request) => {
    const raw = await request.text();
    if (raw.length > 100000) return new Response("Too large", { status: 413 });
    if (!await validWebhookSignature(raw, request.headers.get("x-square-hmacsha256-signature") ?? "")) return new Response("Unauthorized", { status: 401 });
    let event;
    try { event = webhookPayment(JSON.parse(raw)); }
    catch { return new Response("Invalid payment event", { status: 400 }); }
    if (event) await ctx.runMutation(internal.recurring.webhook, event);
    return new Response("OK");
  }),
});

http.route({
  path: QBO_BRIDGE_PATH,
  method: "POST",
  handler: handle,
});

http.route({
  path: "/intake",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!bearerMatches(request, "INTAKE_BEARER")) return json({ outcome: "unavailable" }, 401);
    const body = await readJson(request, INTAKE_BODY_LIMIT);
    if (body.ok === false) return json({ outcome: "invalid" }, 400);
    const record = body.value;
    if (!isRecord(record)) return json({ outcome: "invalid" }, 400);
    const attemptId = parseAttemptId(record.attemptId);
    const rateKey = parseRateKey(record.rateKey);
    if (!attemptId || !rateKey || typeof record.canonical !== "string") {
      return json({ outcome: "invalid" }, 400);
    }
    const limits = limitsFromEnv();
    const result = await ctx.runMutation(internal.intake.accept, {
      attemptId,
      canonical: record.canonical,
      rateKey,
      providerConfigured: providerConfigured(),
      ...limits,
      now: Date.now(),
    });
    return json(result, statusFor(result.outcome));
  }),
});

http.route({
  path: "/intake/recent",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!bearerMatches(request, "INTAKE_BEARER")) return json({ outcome: "unavailable" }, 401);
    const requests = await ctx.runQuery(internal.intake.listRecent, {});
    return json({ requests }, 200);
  }),
});

http.route({
  path: "/intake/receipt",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!bearerMatches(request, "INTAKE_BEARER")) return json({ outcome: "unavailable" }, 401);
    const body = await readJson(request, INTAKE_BODY_LIMIT);
    if (body.ok === false || !isRecord(body.value) || typeof body.value.receiptId !== "string") {
      return json({ outcome: "invalid" }, 400);
    }
    const receipt = await ctx.runQuery(internal.intake.read, {
      receiptId: body.value.receiptId,
    });
    if (!receipt) return json({ receipt: null }, 404);
    return json({ receipt }, 200);
  }),
});

const WOO_WEBHOOK_BODY_LIMIT = 4 * 1024 * 1024;
const ORDER_TOPICS = new Set(["order.created", "order.updated", "order.deleted", "order.restored"]);

/**
 * WooCommerce product and order webhooks. Woo pings this URL unsigned when a webhook is
 * saved, so a ping answers 200 and changes nothing. Every other delivery must
 * carry a valid signature. The work is scheduled so Woo gets its answer at once,
 * because Woo turns a webhook off after repeated failed deliveries.
 */
http.route({
  path: "/woo/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const read = await readText(request, WOO_WEBHOOK_BODY_LIMIT);
    if (read.ok === false) return json({ outcome: "too_large" }, 413);
    const topic = request.headers.get("x-wc-webhook-topic");
    if (topic === null && /^webhook_id=\d+$/.test(read.value.trim())) return json({ outcome: "pong" }, 200);
    const secret = process.env.WOO_WEBHOOK_SECRET?.trim() ?? "";
    const signature = request.headers.get("x-wc-webhook-signature") ?? "";
    if (!secret || !(await wooSignatureMatches(secret, read.value, signature))) return json({ outcome: "unauthorized" }, 401);
    if (topic !== null && topic.startsWith("product.")) {
      await ctx.scheduler.runAfter(0, internal.wooSync.handleEvent, { topic, body: read.value });
      return json({ outcome: "accepted" }, 200);
    }
    if (topic !== null && ORDER_TOPICS.has(topic)) {
      await ctx.scheduler.runAfter(0, internal.wooOrders.handleEvent, { topic, body: read.value });
      return json({ outcome: "accepted" }, 200);
    }
    return json({ outcome: "ignored" }, 200);
  }),
});

const COMMAND_BODY_LIMIT = 256 * 1024;

function commandRoute(
  secretName: "WMS_COMMAND_BEARER" | "STOREFRONT_COMMAND_BEARER",
  registry: Record<string, FunctionReference<"mutation", "internal">>,
  withActor: boolean,
) {
  return httpAction(async (ctx, request) => {
    if (!bearerMatches(request, secretName)) return json({ ok: false, error: { code: "unauthorized" } }, 401);
    const body = await readJson(request, COMMAND_BODY_LIMIT);
    if (body.ok === false || !isRecord(body.value)) return json({ ok: false, error: { code: "invalid" } }, 400);
    const { command, args, actor } = body.value;
    if (typeof command !== "string" || !Object.prototype.hasOwnProperty.call(registry, command) || !isRecord(args)) {
      return json({ ok: false, error: { code: "unknown_command" } }, 404);
    }
    if (withActor && !(isRecord(actor) && typeof actor.userId === "string" && typeof actor.orgId === "string")) {
      return json({ ok: false, error: { code: "invalid_actor" } }, 400);
    }
    const reference = registry[command];
    const input = withActor && isRecord(actor) ? { ...args, actor: { userId: actor.userId, orgId: actor.orgId } } : args;
    try {
      const result: unknown = await ctx.runMutation(reference, input);
      return json({ ok: true, result: result ?? null }, 200);
    } catch (error) {
      const data = error instanceof ConvexError ? errorData(error.data) : null;
      if (isRecord(data) && typeof data.code === "string") return json({ ok: false, error: data }, 422);
      const name = error instanceof Error ? error.name : "Error";
      console.error("[command] failed", command, name);
      return json({ ok: false, error: { code: "failed", message: "The command failed. Check its arguments and try again." } }, 500);
    }
  });
}

http.route({ path: "/wms/command", method: "POST", handler: commandRoute("WMS_COMMAND_BEARER", WMS_COMMANDS, true) });
http.route({
  path: "/storefront/command",
  method: "POST",
  handler: commandRoute("STOREFRONT_COMMAND_BEARER", STOREFRONT_COMMANDS, false),
});

const CLIENT_API_ORDER_BODY_LIMIT = 256 * 1024;

function parseOptionalPositiveInt(
  raw: string | null,
): { ok: true; value: number | undefined } | { ok: false } {
  if (raw === null || raw.trim() === "") return { ok: true, value: undefined };
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return { ok: false };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) return { ok: false };
  return { ok: true, value };
}

function clientApiError(
  status: number,
  code: string,
  message: string,
): Response {
  return json({ error: { code, message } }, status);
}

function handleClientApiFailure(error: unknown, fallbackLabel: string): Response {
  const data = error instanceof ConvexError ? errorData(error.data) : null;
  if (isRecord(data) && typeof data.code === "string") {
    const message =
      typeof data.message === "string" ? data.message : "Request rejected.";
    const status =
      data.code === "invalid_cursor" || data.code === "invalid_request"
        ? 400
        : data.code === "forbidden"
          ? 403
          : 422;
    return clientApiError(status, data.code, message);
  }
  const name = error instanceof Error ? error.name : "Error";
  console.error("[client-api] failed", fallbackLabel, name);
  return clientApiError(500, "internal_error", "Internal server error.");
}

async function authenticateClientApi(
  ctx: ActionCtx,
  request: Request,
  requiredScope: ClientApiScope,
) {
  const header = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!header.startsWith(prefix)) {
    return {
      ok: false as const,
      response: clientApiError(401, "unauthorized", "Missing Bearer API key."),
    };
  }
  const rawKey = header.slice(prefix.length).trim();
  if (!rawKey) {
    return {
      ok: false as const,
      response: clientApiError(401, "unauthorized", "Missing Bearer API key."),
    };
  }
  const keyHash = await sha256Hex(rawKey);
  const auth = await ctx.runMutation(internal.clientApi.authenticate, {
    keyHash,
    requiredScope,
  });
  if (!auth.ok) {
    return {
      ok: false as const,
      response: clientApiError(auth.status, auth.code, auth.message),
    };
  }
  return { ok: true as const, auth };
}

http.route({
  path: "/api/v1/catalog",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const check = await authenticateClientApi(ctx, request, "catalog:read");
    if (!check.ok) return check.response;
    const url = new URL(request.url);
    const limit = parseOptionalPositiveInt(url.searchParams.get("limit"));
    if (!limit.ok) {
      return clientApiError(
        400,
        "invalid_request",
        "limit must be a positive integer.",
      );
    }
    try {
      const page = await ctx.runQuery(internal.clientApi.catalogPage, {
        storefrontId: check.auth.storefrontId,
        ...(limit.value !== undefined ? { limit: limit.value } : {}),
        ...(url.searchParams.get("cursor")
          ? { cursor: url.searchParams.get("cursor") }
          : {}),
        ...(url.searchParams.get("brand")
          ? { brand: url.searchParams.get("brand")! }
          : {}),
        ...(url.searchParams.get("category")
          ? { category: url.searchParams.get("category")! }
          : {}),
        ...(url.searchParams.get("q") ? { q: url.searchParams.get("q")! } : {}),
      });
      return json(page, 200);
    } catch (error) {
      return handleClientApiFailure(error, "GET /api/v1/catalog");
    }
  }),
});

http.route({
  path: "/api/v1/catalog/skus",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const check = await authenticateClientApi(ctx, request, "catalog:read");
    if (!check.ok) return check.response;
    const url = new URL(request.url);
    const limit = parseOptionalPositiveInt(url.searchParams.get("limit"));
    if (!limit.ok) {
      return clientApiError(
        400,
        "invalid_request",
        "limit must be a positive integer.",
      );
    }
    try {
      const page = await ctx.runQuery(internal.clientApi.catalogSkusPage, {
        storefrontId: check.auth.storefrontId,
        ...(limit.value !== undefined ? { limit: limit.value } : {}),
        ...(url.searchParams.get("cursor")
          ? { cursor: url.searchParams.get("cursor") }
          : {}),
        ...(url.searchParams.get("brand")
          ? { brand: url.searchParams.get("brand")! }
          : {}),
        ...(url.searchParams.get("category")
          ? { category: url.searchParams.get("category")! }
          : {}),
        ...(url.searchParams.get("q") ? { q: url.searchParams.get("q")! } : {}),
      });
      return json(page, 200);
    } catch (error) {
      return handleClientApiFailure(error, "GET /api/v1/catalog/skus");
    }
  }),
});

http.route({
  path: "/api/v1/catalog/product",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const check = await authenticateClientApi(ctx, request, "catalog:read");
    if (!check.ok) return check.response;
    const url = new URL(request.url);
    const slug = url.searchParams.get("slug")?.trim() || undefined;
    const sku = url.searchParams.get("sku")?.trim() || undefined;
    if (!slug && !sku) {
      return clientApiError(
        400,
        "invalid_request",
        "Provide a slug or sku query parameter.",
      );
    }
    try {
      const product = await ctx.runQuery(internal.clientApi.catalogProduct, {
        storefrontId: check.auth.storefrontId,
        ...(slug ? { slug } : {}),
        ...(sku ? { sku } : {}),
      });
      if (!product) {
        return clientApiError(404, "not_found", "Product not found.");
      }
      return json(product, 200);
    } catch (error) {
      return handleClientApiFailure(error, "GET /api/v1/catalog/product");
    }
  }),
});

http.route({
  path: "/api/v1/orders",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const check = await authenticateClientApi(ctx, request, "orders:write");
    if (!check.ok) return check.response;
    const body = await readJson(request, CLIENT_API_ORDER_BODY_LIMIT);
    if (body.ok === false) {
      if (body.reason === "too_large") {
        return clientApiError(
          413,
          "payload_too_large",
          "Request body exceeds 256 KB.",
        );
      }
      return clientApiError(
        400,
        "invalid_request",
        "Request body must be valid JSON.",
      );
    }
    const parsed = parseApiOrderPayload(body.value);
    if (!parsed.ok) {
      return clientApiError(400, parsed.code, parsed.message);
    }
    try {
      const result = await ctx.runMutation(internal.clientApi.submitOrder, {
        storefrontId: check.auth.storefrontId,
        ...parsed.value,
      });
      return json(result, result.kind === "created" ? 201 : 200);
    } catch (error) {
      return handleClientApiFailure(error, "POST /api/v1/orders");
    }
  }),
});

http.route({
  path: "/api/v1/orders",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const check = await authenticateClientApi(ctx, request, "orders:read");
    if (!check.ok) return check.response;
    const url = new URL(request.url);
    const externalOrderId = url.searchParams.get("externalOrderId")?.trim() ?? "";
    if (!externalOrderId || externalOrderId.length > 120) {
      return clientApiError(
        400,
        "invalid_request",
        "Provide a valid externalOrderId query parameter.",
      );
    }
    try {
      const order = await ctx.runQuery(internal.clientApi.getOrder, {
        storefrontId: check.auth.storefrontId,
        externalOrderId,
      });
      if (!order) {
        return clientApiError(404, "not_found", "Order not found.");
      }
      return json(order, 200);
    } catch (error) {
      return handleClientApiFailure(error, "GET /api/v1/orders");
    }
  }),
});

export default http;

/** Constant-time compare against a server-only secret. An unset secret refuses every caller. */
function bearerMatches(request: Request, secretName: "INTAKE_BEARER" | "WMS_COMMAND_BEARER" | "STOREFRONT_COMMAND_BEARER"): boolean {
  const secret = process.env[secretName]?.trim() ?? "";
  const header = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!secret || !header.startsWith(prefix)) return false;
  const presented = header.slice(prefix.length);
  if (presented.length !== secret.length) return false;
  let difference = 0;
  for (let index = 0; index < presented.length; index += 1) {
    difference |= presented.charCodeAt(index) ^ secret.charCodeAt(index);
  }
  return difference === 0;
}

function providerConfigured(): boolean {
  return Boolean(process.env.SENDGRID_API_KEY?.trim());
}

function limitsFromEnv(): {
  hourlyLimit: number;
  capacity: number;
  maxBuckets: number;
} {
  if (process.env.INTAKE_LIMIT_FIXTURE !== "1") {
    return {
      hourlyLimit: INTAKE_HOURLY_LIMIT,
      capacity: INTAKE_CAPACITY,
      maxBuckets: INTAKE_MAX_BUCKETS,
    };
  }
  return {
    hourlyLimit: positiveInt(process.env.INTAKE_HOURLY_LIMIT, INTAKE_HOURLY_LIMIT),
    capacity: positiveInt(process.env.INTAKE_CAPACITY, INTAKE_CAPACITY),
    maxBuckets: positiveInt(process.env.INTAKE_MAX_BUCKETS, INTAKE_MAX_BUCKETS),
  };
}

function positiveInt(raw: string | undefined, fallback: number): number {
  if (!raw || !/^[1-9]\d*$/.test(raw)) return fallback;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : fallback;
}

async function readText(
  request: Request,
  limit: number,
): Promise<{ ok: true; value: string } | { ok: false; reason: "too_large" }> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > limit) return { ok: false, reason: "too_large" };
  const reader = request.body?.getReader();
  if (!reader) return { ok: true, value: "" };
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return { ok: false, reason: "too_large" };
    }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, value: new TextDecoder().decode(bytes) };
}

async function readJson(
  request: Request,
  limit: number,
): Promise<
  { ok: true; value: unknown } | { ok: false; reason: "too_large" | "invalid" }
> {
  const read = await readText(request, limit);
  if (read.ok === false) return read;
  if (read.value === "") return { ok: false, reason: "invalid" };
  try {
    return { ok: true, value: JSON.parse(read.value) };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

function statusFor(outcome: string): number {
  switch (outcome) {
    case "recorded":
    case "replay":
      return 200;
    case "invalid":
      return 400;
    case "conflict":
      return 409;
    case "limited":
      return 429;
    default:
      return 400;
  }
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function errorData(data: unknown): unknown {
  if (typeof data !== "string") return data;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
