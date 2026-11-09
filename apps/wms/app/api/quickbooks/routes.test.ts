import { afterEach, beforeEach, expect, test, vi } from "vitest";

const protect = vi.hoisted(() => {
  process.env.WMS_ADMIN_ORG_SLUG = "admin";
  return vi.fn();
});

vi.mock("@clerk/nextjs/server", () => ({
  auth: { protect },
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

import { readQuickbooksConfig } from "@/lib/quickbooks-config";
import { GET as callback } from "./callback/route";
import { POST as check } from "./check/route";
import { POST as connect } from "./connect/route";

const ENV_NAMES = [
  "INTUIT_DEV_CLIENT_ID",
  "INTUIT_DEV_CLIENT_SECRET",
  "INTUIT_PROD_CLIENT_ID",
  "INTUIT_PROD_CLIENT_SECRET",
  "INTUIT_CLIENT_ID",
  "INTUIT_CLIENT_SECRET",
  "NEXT_PUBLIC_CONVEX_SITE_URL",
  "INTUIT_ENVIRONMENT",
  "INTUIT_REDIRECT_URI",
  "WMS_ADMIN_ORG_SLUG",
] as const;
const saved = new Map(ENV_NAMES.map((name) => [name, process.env[name]]));
const PRODUCTION_CALLBACK = "https://total-health-supply-wms.vercel.app/api/quickbooks/callback";
const SITE = "https://example.convex.site";

beforeEach(() => {
  for (const name of ENV_NAMES) delete process.env[name];
  process.env.INTUIT_DEV_CLIENT_ID = "test-client";
  process.env.INTUIT_DEV_CLIENT_SECRET = "test-secret";
  process.env.NEXT_PUBLIC_CONVEX_SITE_URL = SITE;
  process.env.WMS_ADMIN_ORG_SLUG = "admin";
  vi.spyOn(globalThis, "fetch").mockImplementation(() => {
    throw new Error("bridge fetch");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const [name, value] of saved) restore(name, value);
});

test("routes without a session do not call the bridge", async () => {
  protect.mockRejectedValue(new Error("UNAUTHENTICATED"));
  const request = new Request("http://localhost:3001/api/quickbooks/connect", { method: "POST" });
  await expect(connect(request)).rejects.toThrow("UNAUTHENTICATED");
  await expect(check(request)).rejects.toThrow("UNAUTHENTICATED");
  await expect(callback(new Request("http://localhost:3001/api/quickbooks/callback"))).rejects.toThrow("UNAUTHENTICATED");
  expect(fetch).not.toHaveBeenCalled();
});

test("the wrong organization redirects to access and does not call the bridge", async () => {
  protect.mockResolvedValue(session("other", "org_other"));
  await expect(connect(new Request("http://localhost:3001/api/quickbooks/connect", { method: "POST" }))).rejects.toThrow(
    "REDIRECT:/access",
  );
  expect(fetch).not.toHaveBeenCalled();
});

test("a cross-origin connect or check is forbidden", async () => {
  protect.mockResolvedValue(session("admin", "org_admin"));
  const headers = { origin: "https://evil.example" };
  const connectResponse = await connect(
    new Request("http://localhost:3001/api/quickbooks/connect", { method: "POST", headers }),
  );
  const checkResponse = await check(new Request("http://localhost:3001/api/quickbooks/check", { method: "POST", headers }));
  expect(connectResponse.status).toBe(403);
  expect(checkResponse.status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
});

test("a signed-in connect calls the bridge only after the gate", async () => {
  protect.mockResolvedValue(session("admin", "org_admin"));
  vi.mocked(fetch).mockResolvedValue(
    new Response(
      JSON.stringify({
        error: "missing_config",
        problem: { kind: "missing", environment: "sandbox", names: ["INTUIT_DEV_CLIENT_SECRET"] },
        legacyPresent: true,
      }),
      { status: 503 },
    ),
  );
  const response = await connect(
    new Request("http://localhost:3001/api/quickbooks/connect", {
      method: "POST",
      headers: { origin: "http://localhost:3001" },
    }),
  );
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/quickbooks?outcome=not_configured");
  expect(fetch).toHaveBeenCalledOnce();
  const target = vi.mocked(fetch).mock.calls[0]?.[0];
  expect(String(target)).toBe("https://example.convex.site/qbo/bridge");
  const init = vi.mocked(fetch).mock.calls[0]?.[1];
  expect(String(init?.body).includes("test-secret")).toBe(false);
});

test("readQuickbooksConfig selects sandbox by default and reads only the dev key names", () => {
  const ready = readQuickbooksConfig({
    INTUIT_DEV_CLIENT_ID: "dev-client",
    INTUIT_DEV_CLIENT_SECRET: "dev-secret",
    INTUIT_PROD_CLIENT_ID: "prod-client",
    INTUIT_PROD_CLIENT_SECRET: "prod-secret",
    NEXT_PUBLIC_CONVEX_SITE_URL: SITE,
  });
  expect(ready).toEqual({
    ok: true,
    config: {
      environment: "sandbox",
      environmentIsDefault: true,
      legacyNamesPresent: false,
      redirectUri: "http://localhost:3001/api/quickbooks/callback",
      bridgeUrl: "https://example.convex.site/qbo/bridge",
      clientId: "dev-client",
      clientSecret: "dev-secret",
    },
  });
  const remoteHttp = readQuickbooksConfig({
    INTUIT_DEV_CLIENT_ID: "dev-client",
    INTUIT_DEV_CLIENT_SECRET: "dev-secret",
    NEXT_PUBLIC_CONVEX_SITE_URL: SITE,
    INTUIT_REDIRECT_URI: "http://example.com/api/quickbooks/callback",
  });
  expect(remoteHttp.ok).toBe(false);
  if (!remoteHttp.ok) expect(remoteHttp.problems).toContainEqual({ kind: "redirect_invalid", reason: "http_needs_localhost" });
  const legacyOnly = readQuickbooksConfig({
    INTUIT_CLIENT_ID: "old-client",
    INTUIT_CLIENT_SECRET: "old-secret",
    NEXT_PUBLIC_CONVEX_SITE_URL: SITE,
  });
  expect(legacyOnly).toMatchObject({
    ok: false,
    problems: [
      { kind: "missing", runtime: "wms", names: ["INTUIT_DEV_CLIENT_ID", "INTUIT_DEV_CLIENT_SECRET"] },
      { kind: "legacy_names", runtime: "wms" },
    ],
  });
});

test("readQuickbooksConfig selects production only on the exact switch and needs its https callback", () => {
  const production = {
    INTUIT_DEV_CLIENT_ID: "dev-client",
    INTUIT_DEV_CLIENT_SECRET: "dev-secret",
    INTUIT_PROD_CLIENT_ID: "prod-client",
    INTUIT_PROD_CLIENT_SECRET: "prod-secret",
    NEXT_PUBLIC_CONVEX_SITE_URL: SITE,
    INTUIT_ENVIRONMENT: "production",
  };
  expect(readQuickbooksConfig({ ...production, INTUIT_REDIRECT_URI: PRODUCTION_CALLBACK })).toMatchObject({
    ok: true,
    config: {
      environment: "production",
      environmentIsDefault: false,
      redirectUri: PRODUCTION_CALLBACK,
      clientId: "prod-client",
      clientSecret: "prod-secret",
    },
  });
  expect(readQuickbooksConfig(production)).toMatchObject({ ok: false, problems: [{ kind: "redirect_required" }] });
  const insecure = readQuickbooksConfig({
    ...production,
    INTUIT_REDIRECT_URI: "http://localhost:3001/api/quickbooks/callback",
  });
  expect(insecure).toMatchObject({ ok: false, problems: [{ kind: "redirect_invalid", reason: "needs_https" }] });
  const prodKeysWithoutSwitch = readQuickbooksConfig({ ...production, INTUIT_ENVIRONMENT: undefined });
  expect(prodKeysWithoutSwitch).toMatchObject({ ok: true, config: { environment: "sandbox", clientId: "dev-client" } });
  expect(readQuickbooksConfig({ ...production, INTUIT_ENVIRONMENT: "Production" })).toMatchObject({
    ok: false,
    problems: [{ kind: "environment_invalid", runtime: "wms" }],
  });
  const missingProd = readQuickbooksConfig({
    ...production,
    INTUIT_PROD_CLIENT_SECRET: " ",
    INTUIT_REDIRECT_URI: PRODUCTION_CALLBACK,
  });
  expect(missingProd).toMatchObject({
    ok: false,
    problems: [{ kind: "missing", runtime: "wms", names: ["INTUIT_PROD_CLIENT_SECRET"] }],
  });
});

test("a production connect from another origin than the registered callback does not start", async () => {
  protect.mockResolvedValue(session("admin", "org_admin"));
  process.env.INTUIT_ENVIRONMENT = "production";
  process.env.INTUIT_PROD_CLIENT_ID = "prod-client";
  process.env.INTUIT_PROD_CLIENT_SECRET = "prod-secret";
  process.env.INTUIT_REDIRECT_URI = PRODUCTION_CALLBACK;
  const response = await connect(
    new Request("http://localhost:3001/api/quickbooks/connect", {
      method: "POST",
      headers: { origin: "http://localhost:3001" },
    }),
  );
  expect(response.headers.get("location")).toBe("/quickbooks?outcome=redirect_mismatch");
  expect(fetch).not.toHaveBeenCalled();
});

function session(orgSlug: string, orgId: string) {
  return {
    userId: "user_1",
    orgId,
    orgSlug,
  };
}

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
