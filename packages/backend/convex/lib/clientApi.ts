import { v, type Infer } from "convex/values";

export const clientApiScopeV = v.union(
  v.literal("catalog:read"),
  v.literal("orders:write"),
  v.literal("orders:read"),
);
export type ClientApiScope = Infer<typeof clientApiScopeV>;

export const ALL_CLIENT_API_SCOPES: readonly ClientApiScope[] = [
  "catalog:read",
  "orders:write",
  "orders:read",
];

const API_KEY_PREFIX = "ths_live_";
const API_KEY_RANDOM_BYTES = 24;
const API_KEY_DISPLAY_PREFIX_LENGTH = 17;
const WEBHOOK_SECRET_PREFIX = "whsec_";
const WEBHOOK_SECRET_RANDOM_BYTES = 32;
const MAX_WEBHOOK_URL_LENGTH = 2048;

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return bytesToHex(new Uint8Array(digest));
}

export async function generateApiKey(): Promise<{
  rawKey: string;
  prefix: string;
  keyHash: string;
}> {
  const rawKey = `${API_KEY_PREFIX}${randomHex(API_KEY_RANDOM_BYTES)}`;
  const prefix = rawKey.slice(0, API_KEY_DISPLAY_PREFIX_LENGTH);
  const keyHash = await sha256Hex(rawKey);
  return { rawKey, prefix, keyHash };
}

export function generateWebhookSecret(): string {
  return `${WEBHOOK_SECRET_PREFIX}${randomHex(WEBHOOK_SECRET_RANDOM_BYTES)}`;
}

export async function signWebhookPayload(
  secret: string,
  timestamp: number,
  body: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${body}`),
  );
  return `sha256=${bytesToHex(new Uint8Array(mac))}`;
}

export async function verifyWebhookSignature(
  secret: string,
  timestamp: number,
  body: string,
  signature: string,
): Promise<boolean> {
  if (!secret || !signature) return false;
  const expected = await signWebhookPayload(secret, timestamp, body);
  if (expected.length !== signature.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  }
  return difference === 0;
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (!Number.isInteger(value) || value < 0 || value > 255) return null;
    octets.push(value);
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

function isBlockedIpv4(octets: [number, number, number, number]): boolean {
  const [a, b] = octets;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function isBlockedIpv6(rawHost: string): boolean {
  const host =
    rawHost.startsWith("[") && rawHost.endsWith("]")
      ? rawHost.slice(1, -1).toLowerCase()
      : rawHost.toLowerCase();
  if (!host.includes(":")) return false;
  const withoutZone = host.split("%")[0] ?? host;
  if (withoutZone === "::" || withoutZone === "::1") return true;
  if (withoutZone.startsWith("fc") || withoutZone.startsWith("fd")) return true;
  if (/^fe[89ab][0-9a-f]:/.test(withoutZone) || withoutZone === "fe80::") {
    return true;
  }
  if (withoutZone.startsWith("::ffff:")) {
    const mapped = withoutZone.slice("::ffff:".length);
    const ipv4 = parseIpv4(mapped);
    if (ipv4) return isBlockedIpv4(ipv4);
    const hexPair = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
    if (hexPair) {
      const high = Number.parseInt(hexPair[1]!, 16);
      const low = Number.parseInt(hexPair[2]!, 16);
      return isBlockedIpv4([
        (high >> 8) & 0xff,
        high & 0xff,
        (low >> 8) & 0xff,
        low & 0xff,
      ]);
    }
  }
  return false;
}

export function validateWebhookUrl(
  raw: string,
): { ok: true; url: string } | { ok: false; code: string; message: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_WEBHOOK_URL_LENGTH) {
    return {
      ok: false,
      code: "invalid_webhook_url",
      message: "Enter a valid HTTPS webhook URL.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      code: "invalid_webhook_url",
      message: "Enter a valid HTTPS webhook URL.",
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      code: "webhook_https_required",
      message: "Webhook URLs must use HTTPS.",
    };
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return {
      ok: false,
      code: "webhook_credentials_forbidden",
      message: "Webhook URLs must not include embedded credentials.",
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host) {
    return {
      ok: false,
      code: "invalid_webhook_url",
      message: "Enter a valid HTTPS webhook URL.",
    };
  }

  if (host === "localhost" || host.endsWith(".localhost")) {
    return {
      ok: false,
      code: "webhook_host_forbidden",
      message: "Webhook URLs cannot target localhost or private networks.",
    };
  }

  const ipv4 = parseIpv4(host);
  if (ipv4 && isBlockedIpv4(ipv4)) {
    return {
      ok: false,
      code: "webhook_host_forbidden",
      message: "Webhook URLs cannot target loopback, private, or link-local addresses.",
    };
  }

  if (isBlockedIpv6(host)) {
    return {
      ok: false,
      code: "webhook_host_forbidden",
      message: "Webhook URLs cannot target loopback, private, or link-local addresses.",
    };
  }

  return { ok: true, url: parsed.toString() };
}

export type ParsedApiOrderPayload = {
  externalOrderId: string;
  shipTo: {
    name: string;
    address1: string;
    address2?: string;
    city: string;
    state: string;
    postcode: string;
    country: string;
  };
  items: Array<{
    sku: string;
    quantity: number;
    sellUnitPrice?: number;
  }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredText(
  value: unknown,
  field: string,
  maxLength: number,
): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof value !== "string") {
    return { ok: false, message: `${field} must be a string.` };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: false, message: `${field} is required.` };
  }
  if (trimmed.length > maxLength) {
    return {
      ok: false,
      message: `${field} must be at most ${maxLength} characters.`,
    };
  }
  return { ok: true, value: trimmed };
}

function optionalText(
  value: unknown,
  field: string,
  maxLength: number,
): { ok: true; value: string | undefined } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, value: undefined };
  if (typeof value !== "string") {
    return { ok: false, message: `${field} must be a string.` };
  }
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: undefined };
  if (trimmed.length > maxLength) {
    return {
      ok: false,
      message: `${field} must be at most ${maxLength} characters.`,
    };
  }
  return { ok: true, value: trimmed };
}

export function parseApiOrderPayload(
  raw: unknown,
):
  | { ok: true; value: ParsedApiOrderPayload }
  | { ok: false; code: "invalid_request"; message: string } {
  if (!isRecord(raw)) {
    return {
      ok: false,
      code: "invalid_request",
      message: "Request body must be a JSON object.",
    };
  }

  const externalOrderId = requiredText(
    raw.externalOrderId,
    "externalOrderId",
    120,
  );
  if (!externalOrderId.ok) {
    return { ok: false, code: "invalid_request", message: externalOrderId.message };
  }

  if (!isRecord(raw.shipTo)) {
    return {
      ok: false,
      code: "invalid_request",
      message: "shipTo must be an object.",
    };
  }

  const name = requiredText(raw.shipTo.name, "shipTo.name", 200);
  if (!name.ok) {
    return { ok: false, code: "invalid_request", message: name.message };
  }
  const address1 = requiredText(raw.shipTo.address1, "shipTo.address1", 200);
  if (!address1.ok) {
    return { ok: false, code: "invalid_request", message: address1.message };
  }
  const address2 = optionalText(raw.shipTo.address2, "shipTo.address2", 200);
  if (!address2.ok) {
    return { ok: false, code: "invalid_request", message: address2.message };
  }
  const city = requiredText(raw.shipTo.city, "shipTo.city", 120);
  if (!city.ok) {
    return { ok: false, code: "invalid_request", message: city.message };
  }
  const state = requiredText(raw.shipTo.state, "shipTo.state", 120);
  if (!state.ok) {
    return { ok: false, code: "invalid_request", message: state.message };
  }
  const postcode = requiredText(raw.shipTo.postcode, "shipTo.postcode", 40);
  if (!postcode.ok) {
    return { ok: false, code: "invalid_request", message: postcode.message };
  }
  const country = optionalText(raw.shipTo.country, "shipTo.country", 40);
  if (!country.ok) {
    return { ok: false, code: "invalid_request", message: country.message };
  }

  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    return {
      ok: false,
      code: "invalid_request",
      message: "items must be a non-empty array.",
    };
  }
  if (raw.items.length > 100) {
    return {
      ok: false,
      code: "invalid_request",
      message: "items may include at most 100 lines per order.",
    };
  }

  const items: ParsedApiOrderPayload["items"] = [];
  for (let index = 0; index < raw.items.length; index += 1) {
    const entry = raw.items[index];
    if (!isRecord(entry)) {
      return {
        ok: false,
        code: "invalid_request",
        message: `items[${index}] must be an object.`,
      };
    }
    const sku = requiredText(entry.sku, `items[${index}].sku`, 120);
    if (!sku.ok) {
      return { ok: false, code: "invalid_request", message: sku.message };
    }
    if (
      typeof entry.quantity !== "number" ||
      !Number.isSafeInteger(entry.quantity) ||
      entry.quantity <= 0 ||
      entry.quantity > 100_000
    ) {
      return {
        ok: false,
        code: "invalid_request",
        message: `items[${index}].quantity must be a positive integer.`,
      };
    }
    let sellUnitPrice: number | undefined;
    if (entry.sellUnitPrice !== undefined) {
      if (
        typeof entry.sellUnitPrice !== "number" ||
        !Number.isFinite(entry.sellUnitPrice) ||
        entry.sellUnitPrice < 0
      ) {
        return {
          ok: false,
          code: "invalid_request",
          message: `items[${index}].sellUnitPrice must be a non-negative number.`,
        };
      }
      sellUnitPrice = Math.round(entry.sellUnitPrice * 100) / 100;
    }
    items.push({
      sku: sku.value,
      quantity: entry.quantity,
      ...(sellUnitPrice !== undefined ? { sellUnitPrice } : {}),
    });
  }

  return {
    ok: true,
    value: {
      externalOrderId: externalOrderId.value,
      shipTo: {
        name: name.value,
        address1: address1.value,
        ...(address2.value !== undefined ? { address2: address2.value } : {}),
        city: city.value,
        state: state.value,
        postcode: postcode.value,
        country: country.value ?? "US",
      },
      items,
    },
  };
}
