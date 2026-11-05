import {
  INTAKE_BODY_LIMIT,
  INTAKE_DEADLINE_MS,
  parseAttemptId,
  parseIntake,
  type IntakeAck,
} from "@ths/backend/intake";

const CATALOG_ORIGIN = "https://cheerful-crow-480.convex.cloud";

type IntakeEnv = Record<string, string | undefined>;

export type IntakeRequestResult = {
  status: number;
  body: IntakeAck;
};

export async function submitIntake(
  request: Request,
  options: {
    env?: IntakeEnv;
    fetchImpl?: typeof fetch;
    deadlineMs?: number;
  } = {},
): Promise<IntakeRequestResult> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const deadlineMs = options.deadlineMs ?? INTAKE_DEADLINE_MS;
  const allowed = allowedOrigins(env.INTAKE_ALLOWED_ORIGINS);
  if (!allowed) return outcome("unavailable", 503);

  const origin = request.headers.get("origin");
  if (!origin || !allowed.has(origin)) return outcome("invalid", 403);

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return outcome("invalid", 415);
  }

  const bytes = await readLimited(request, INTAKE_BODY_LIMIT);
  if (bytes === "too-large") return outcome("invalid", 413);
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return outcome("invalid", 400);
  }
  if (!isRecord(payload)) return outcome("invalid", 400);
  if (payload.website !== undefined && payload.website !== "") {
    return outcome("invalid", 400);
  }
  const attemptId = parseAttemptId(payload.attemptId);
  const parsed = parseIntake(payload.intake);
  if (!attemptId || !parsed.ok) return outcome("invalid", 400);

  const rateKey = await rateKeyFor(request, env);
  if (!rateKey) return outcome("unavailable", 503);
  const site = intakeSite(env.INTAKE_SITE_URL);
  const bearer = env.INTAKE_BEARER?.trim();
  if (!site || !bearer) return outcome("unavailable", 503);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineMs);
  try {
    const response = await fetchImpl(new URL("/intake", site), {
      method: "POST",
      headers: {
        authorization: `Bearer ${bearer}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        attemptId,
        rateKey,
        canonical: parsed.canonical,
      }),
      signal: controller.signal,
    });
    if (response.status === 404 || response.status === 401) {
      return outcome("unavailable", 503);
    }
    const ack = await response.json().catch(() => null);
    if (!isAck(ack)) return outcome("unconfirmed", 504);
    return { status: statusFor(ack.outcome), body: ack };
  } catch {
    return outcome("unconfirmed", 504);
  } finally {
    clearTimeout(timer);
  }
}

export async function networkRateKey(
  networkId: string,
  secret: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(networkId),
  );
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function rateKeyFor(
  request: Request,
  env: IntakeEnv,
): Promise<string | null> {
  const secret = env.INTAKE_BEARER?.trim();
  if (!secret) return null;
  const networkId = trustedNetworkId(request, env);
  if (!networkId) return null;
  return networkRateKey(networkId, secret);
}

function trustedNetworkId(request: Request, env: IntakeEnv): string | null {
  if (env.INTAKE_TRUST_PROXY === "1") {
    const headerName = env.INTAKE_TRUSTED_IP_HEADER?.trim() || "x-forwarded-for";
    const header = request.headers.get(headerName);
    const hop = header?.split(",")[0]?.trim() ?? "";
    if (!hop || hop.length > 80 || hop.includes(" ")) return null;
    return hop;
  }
  const local = env.INTAKE_LOCAL_NETWORK_ID?.trim();
  if (!local || local.length > 80) return null;
  return local;
}

function allowedOrigins(raw: string | undefined): Set<string> | null {
  const origins = raw
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (!origins || origins.length === 0) return null;
  return new Set(origins);
}

function intakeSite(raw: string | undefined): URL | null {
  if (!raw?.trim()) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.origin === CATALOG_ORIGIN || url.hostname.endsWith(".convex.cloud")) {
    return null;
  }
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  const site = url.protocol === "https:" && url.hostname.endsWith(".convex.site");
  if (!local && !site) return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  return url;
}

async function readLimited(
  request: Request,
  limit: number,
): Promise<Uint8Array | "too-large"> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > limit) return "too-large";
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return "too-large";
    }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function outcome(
  name: Exclude<IntakeAck["outcome"], "recorded" | "replay">,
  status: number,
): IntakeRequestResult {
  return { status, body: { outcome: name } };
}

function statusFor(name: IntakeAck["outcome"]): number {
  switch (name) {
    case "recorded":
    case "replay":
      return 200;
    case "invalid":
      return 400;
    case "conflict":
      return 409;
    case "limited":
      return 429;
    case "unavailable":
      return 503;
    case "unconfirmed":
      return 504;
    default: {
      const unreachable: never = name;
      return unreachable;
    }
  }
}

function isAck(value: unknown): value is IntakeAck {
  if (!isRecord(value) || typeof value.outcome !== "string") return false;
  if (value.outcome === "recorded" || value.outcome === "replay") {
    return typeof value.receiptId === "string" && typeof value.notice === "string";
  }
  return (
    value.outcome === "conflict" ||
    value.outcome === "limited" ||
    value.outcome === "invalid" ||
    value.outcome === "unavailable" ||
    value.outcome === "unconfirmed"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
