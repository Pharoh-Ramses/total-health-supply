import {
  INTAKE_RECENT_LIMIT,
  type IntakeHeader,
  type NoticeState,
  type StoredIntake,
} from "@ths/backend/intake";

const CATALOG_ORIGIN = "https://cheerful-crow-480.convex.cloud";

type IntakeEnv = Record<string, string | undefined>;

export type RecentIntakeResult =
  | { available: false }
  | { available: true; requests: IntakeHeader[] };

export type IntakeReceiptResult =
  | { available: false }
  | { available: true; receipt: StoredIntake | null };

export async function readRecentIntake(
  env: IntakeEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<RecentIntakeResult> {
  const target = intakeTarget(env);
  if (!target) return { available: false };
  try {
    const response = await fetchImpl(new URL("/intake/recent", target.site), {
      method: "POST",
      headers: {
        authorization: `Bearer ${target.bearer}`,
        "content-type": "application/json",
      },
      body: "{}",
      cache: "no-store",
    });
    if (!response.ok) return { available: false };
    const body = (await response.json()) as { requests?: unknown };
    if (!Array.isArray(body.requests)) return { available: false };
    return {
      available: true,
      requests: body.requests.slice(0, INTAKE_RECENT_LIMIT).flatMap(parseHeader),
    };
  } catch {
    return { available: false };
  }
}

export async function readIntakeReceipt(
  receiptId: string,
  env: IntakeEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<IntakeReceiptResult> {
  if (!/^[a-z0-9]+$/.test(receiptId)) return { available: true, receipt: null };
  const target = intakeTarget(env);
  if (!target) return { available: false };
  try {
    const response = await fetchImpl(new URL("/intake/receipt", target.site), {
      method: "POST",
      headers: {
        authorization: `Bearer ${target.bearer}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ receiptId }),
      cache: "no-store",
    });
    if (response.status === 404) return { available: true, receipt: null };
    if (!response.ok) return { available: false };
    const body = (await response.json()) as { receipt?: unknown };
    const receipt = parseReceipt(body.receipt);
    return { available: true, receipt };
  } catch {
    return { available: false };
  }
}

function intakeTarget(env: IntakeEnv): { site: URL; bearer: string } | null {
  const bearer = env.INTAKE_BEARER?.trim() ?? "";
  const raw = env.INTAKE_SITE_URL?.trim() ?? "";
  if (!bearer || !raw) return null;
  let site: URL;
  try {
    site = new URL(raw);
  } catch {
    return null;
  }
  if (site.origin === CATALOG_ORIGIN || site.hostname.endsWith(".convex.cloud")) return null;
  const local = site.hostname === "127.0.0.1" || site.hostname === "localhost";
  const convexSite = site.protocol === "https:" && site.hostname.endsWith(".convex.site");
  if (!local && !convexSite) return null;
  return { site, bearer };
}

function parseHeader(value: unknown): IntakeHeader[] {
  if (!isRecord(value)) return [];
  if ("email" in value || "message" in value || "canonical" in value) return [];
  if (
    typeof value.receiptId !== "string" ||
    (value.kind !== "contact" && value.kind !== "quote") ||
    typeof value.recordedAt !== "number" ||
    typeof value.notice !== "string" ||
    typeof value.label !== "string"
  ) {
    return [];
  }
  return [
    {
      receiptId: value.receiptId,
      kind: value.kind,
      recordedAt: value.recordedAt,
      notice: value.notice as NoticeState,
      label: value.label,
    },
  ];
}

function parseReceipt(value: unknown): StoredIntake | null {
  if (!isRecord(value) || !isRecord(value.intake)) return null;
  if (typeof value.receiptId !== "string" || typeof value.notice !== "string") return null;
  if (value.intake.kind !== "contact" && value.intake.kind !== "quote") return null;
  return value as StoredIntake;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
