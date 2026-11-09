import { httpRouter } from "convex/server";

import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import {
  INTAKE_BODY_LIMIT,
  INTAKE_CAPACITY,
  INTAKE_HOURLY_LIMIT,
  INTAKE_MAX_BUCKETS,
  parseAttemptId,
  parseRateKey,
} from "./intakePayload";
import { QBO_BRIDGE_PATH } from "./lib/qbo/protocol";
import { handle } from "./qboBridge";

const http = httpRouter();

http.route({
  path: QBO_BRIDGE_PATH,
  method: "POST",
  handler: handle,
});

http.route({
  path: "/intake",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!bearerMatches(request)) return json({ outcome: "unavailable" }, 401);
    const body = await readJson(request);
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
    if (!bearerMatches(request)) return json({ outcome: "unavailable" }, 401);
    const requests = await ctx.runQuery(internal.intake.listRecent, {});
    return json({ requests }, 200);
  }),
});

http.route({
  path: "/intake/receipt",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!bearerMatches(request)) return json({ outcome: "unavailable" }, 401);
    const body = await readJson(request);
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

export default http;

function bearerMatches(request: Request): boolean {
  const secret = process.env.INTAKE_BEARER?.trim() ?? "";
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

async function readJson(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > INTAKE_BODY_LIMIT) return { ok: false };
  const reader = request.body?.getReader();
  if (!reader) return { ok: false };
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > INTAKE_BODY_LIMIT) {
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
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) };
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
