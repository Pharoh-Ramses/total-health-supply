import { httpRouter, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";

import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { STOREFRONT_COMMANDS, WMS_COMMANDS } from "../commands";
import {
  INTAKE_BODY_LIMIT,
  INTAKE_CAPACITY,
  INTAKE_HOURLY_LIMIT,
  INTAKE_MAX_BUCKETS,
  parseAttemptId,
  parseRateKey,
} from "./intakePayload";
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

async function readText(request: Request, limit: number): Promise<{ ok: true; value: string } | { ok: false }> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > limit) return { ok: false };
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
      return { ok: false };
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
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  const read = await readText(request, limit);
  if (read.ok === false || read.value === "") return { ok: false };
  try {
    return { ok: true, value: JSON.parse(read.value) };
  } catch {
    return { ok: false };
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
