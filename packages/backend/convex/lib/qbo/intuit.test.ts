import { afterEach, expect, test, vi } from "vitest";

import { isRealmId, type RealmId } from "./protocol";

import {
  INTUIT,
  ITEM_PAGE,
  IntuitApp,
  authorizeUrl,
  countItems,
  exchangeCode,
  getCompanyInfo,
  readItemPage,
  refreshTokens,
} from "./intuit";

const app = IntuitApp.from("test-client", "test-secret");
const production = { accessToken: "a", environment: "production", realmId: realmId("123") } as const;

afterEach(() => {
  vi.restoreAllMocks();
});

test("authorizeUrl stays on Intuit's authorize endpoint", () => {
  const url = new URL(authorizeUrl(app, { redirectUri: "http://localhost:3001/api/quickbooks/callback", state: "abc" }));
  expect(url.origin).toBe("https://appcenter.intuit.com");
  expect(url.pathname).toBe("/connect/oauth2");
  expect(url.searchParams.get("scope")).toBe(INTUIT.scope);
  expect(url.searchParams.get("client_id")).toBe("test-client");
});

test("token and company responses stay in their classes", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch");
  fetchMock.mockResolvedValueOnce(json({ access_token: "a", refresh_token: "r", expires_in: 3600, x_refresh_token_expires_in: 80 }, 200));
  const ok = await exchangeCode(app, { code: "code", redirectUri: "http://localhost/cb" }, { deadline: Date.now() + 1_000 });
  expect(ok.kind).toBe("ok");

  fetchMock.mockResolvedValueOnce(json({ error: "invalid_grant" }, 400));
  expect((await refreshTokens(app, "r", { deadline: Date.now() + 1_000 })).kind).toBe("credential_rejected");

  fetchMock.mockResolvedValueOnce(json({ error: "invalid_client" }, 401));
  expect((await refreshTokens(app, "r", { deadline: Date.now() + 1_000 })).kind).toBe("refused");

  fetchMock.mockResolvedValueOnce(json({ error: "nope" }, 403));
  expect((await refreshTokens(app, "r", { deadline: Date.now() + 1_000 })).kind).toBe("refused");

  for (const status of [408, 429, 500, 503]) {
    fetchMock.mockResolvedValueOnce(json({ error: "down" }, status));
    expect((await refreshTokens(app, "r", { deadline: Date.now() + 1_000 })).kind).toBe("unavailable");
  }

  fetchMock.mockResolvedValueOnce(json({ nope: true }, 200));
  expect((await refreshTokens(app, "r", { deadline: Date.now() + 1_000 })).kind).toBe("unavailable");

  fetchMock.mockRejectedValueOnce(new Error("network"));
  expect((await exchangeCode(app, { code: "code", redirectUri: "http://localhost/cb" }, { deadline: Date.now() + 1_000 })).kind).toBe(
    "unavailable",
  );

  fetchMock.mockResolvedValueOnce(json({ CompanyInfo: { CompanyName: "Clinic", LegalName: null, Country: "US" } }, 200));
  const company = await getCompanyInfo(
    { accessToken: "a", realmId: realmId("123"), environment: "sandbox" },
    { deadline: Date.now() + 1_000 },
  );
  expect(company).toMatchObject({ kind: "ok", value: { name: "Clinic" } });
  const companyUrl = String(fetchMock.mock.calls.at(-1)?.[0]);
  expect(companyUrl).toBe(`${INTUIT.apiHost.sandbox}/v3/company/123/companyinfo/123`);

  fetchMock.mockResolvedValueOnce(json({}, 401));
  expect(
    (await getCompanyInfo({ accessToken: "a", realmId: realmId("123"), environment: "sandbox" }, { deadline: Date.now() + 1_000 })).kind,
  ).toBe("credential_rejected");
});


test("an item page parses each item at its edges and keeps the raw values", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch");
  fetchMock.mockResolvedValueOnce(
    json(
      {
        QueryResponse: {
          startPosition: 1001,
          maxResults: 3,
          Item: [
            { Id: "1", Name: "Gloves", FullyQualifiedName: "Supplies:Gloves", Sku: "GLV-1", Type: "Inventory", Active: true, TrackQtyOnHand: true, QtyOnHand: -1.25 },
            { Id: "2", Name: "Gauze", Sku: "  ", Type: "Inventory", TrackQtyOnHand: true },
            { Id: "3", Name: "Shipping", Type: "Service" },
          ],
        },
      },
      200,
    ),
  );
  expect(await readItemPage(production, 1001, { deadline: Date.now() + 10_000 })).toEqual({
    kind: "ok",
    value: {
      kind: "parsed",
      value: [
        { id: "1", name: "Gloves", fullName: "Supplies:Gloves", sku: "GLV-1", type: "Inventory", active: true, trackQtyOnHand: true, qtyOnHand: -1.25 },
        { id: "2", name: "Gauze", fullName: "Gauze", sku: null, type: "Inventory", active: true, trackQtyOnHand: true, qtyOnHand: null },
        { id: "3", name: "Shipping", fullName: "Shipping", sku: null, type: "Service", active: true, trackQtyOnHand: false, qtyOnHand: null },
      ],
    },
  });
  const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
  expect(url.origin + url.pathname).toBe(`${INTUIT.apiHost.production}/v3/company/123/query`);
  expect(url.searchParams.get("query")).toBe(
    "SELECT * FROM Item WHERE Active IN (true, false) ORDERBY Id STARTPOSITION 1001 MAXRESULTS 1000",
  );
});

test("a nonempty page must echo its start position, and an empty page needs none", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch");
  const page = (start: number) => readItemPage(production, start, { deadline: Date.now() + 10_000 });
  const one = [{ Id: "1", Name: "A", Type: "Inventory" }];

  fetchMock.mockResolvedValueOnce(json({ QueryResponse: { Item: one } }, 200));
  expect(await page(1)).toEqual({ kind: "ok", value: { kind: "malformed" } });
  fetchMock.mockResolvedValueOnce(json({ QueryResponse: { startPosition: 2, Item: one } }, 200));
  expect(await page(1)).toEqual({ kind: "ok", value: { kind: "malformed" } });
  fetchMock.mockResolvedValueOnce(json({ QueryResponse: { startPosition: "1", Item: one } }, 200));
  expect(await page(1)).toEqual({ kind: "ok", value: { kind: "malformed" } });
  fetchMock.mockResolvedValueOnce(json({ QueryResponse: { startPosition: 1, Item: [{ Id: "1", Name: "A", Type: "Inventory", QtyOnHand: "4" }] } }, 200));
  expect(await page(1)).toEqual({ kind: "ok", value: { kind: "malformed" } });
  fetchMock.mockResolvedValueOnce(json({ QueryResponse: { startPosition: 1, Item: one } }, 200));
  expect(await page(1)).toMatchObject({ kind: "ok", value: { kind: "parsed", value: [{ id: "1" }] } });

  fetchMock.mockResolvedValueOnce(json({ QueryResponse: {} }, 200));
  expect(await page(4001)).toEqual({ kind: "ok", value: { kind: "parsed", value: [] } });
  fetchMock.mockResolvedValueOnce(json({ QueryResponse: { startPosition: 4001, Item: [] } }, 200));
  expect(await page(4001)).toEqual({ kind: "ok", value: { kind: "parsed", value: [] } });
  fetchMock.mockResolvedValueOnce(json({ Fault: { Error: [{ code: "5010", Message: "Stale" }] } }, 200));
  expect(await page(1)).toEqual({ kind: "refused", status: 200, error: "5010", intuitTid: "tid" });
});

test("a count reads totalCount and nothing else", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch");
  const count = () => countItems(production, { deadline: Date.now() + 10_000 });
  fetchMock.mockResolvedValueOnce(json({ QueryResponse: { totalCount: 66_936 } }, 200));
  expect(await count()).toEqual({ kind: "ok", value: { kind: "parsed", value: 66_936 } });
  fetchMock.mockResolvedValueOnce(json({ QueryResponse: {} }, 200));
  expect(await count()).toEqual({ kind: "ok", value: { kind: "malformed" } });
  fetchMock.mockResolvedValueOnce(json({ QueryResponse: { totalCount: -1 } }, 200));
  expect(await count()).toEqual({ kind: "ok", value: { kind: "malformed" } });
  expect(new URL(String(fetchMock.mock.calls[0]?.[0])).searchParams.get("query")).toBe(
    "SELECT COUNT(*) FROM Item WHERE Active IN (true, false)",
  );
});

test("each item request gets its own timeout inside the caller's deadline", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch");
  const timeout = vi.spyOn(AbortSignal, "timeout");
  fetchMock.mockResolvedValue(json({ QueryResponse: { totalCount: 1 } }, 200));
  await countItems(production, { deadline: Date.now() + 60_000 });
  expect(timeout.mock.calls.at(-1)?.[0]).toBeLessThanOrEqual(ITEM_PAGE.requestTimeoutMs);
  await countItems(production, { deadline: Date.now() + 2_000 });
  expect(timeout.mock.calls.at(-1)?.[0]).toBeLessThanOrEqual(2_000);
});

function realmId(value: string): RealmId {
  if (!isRealmId(value)) throw new Error("not a realm id");
  return value;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", intuit_tid: "tid" } });
}
