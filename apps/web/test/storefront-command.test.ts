import { expect, test, vi } from "vitest";

import { convexSiteUrl, storefrontCommand } from "../lib/convex/command";

test("the Convex site URL comes from CONVEX_SITE_URL or the cloud URL's site twin", () => {
  expect(convexSiteUrl({ CONVEX_SITE_URL: "http://127.0.0.1:3211/" })).toBe("http://127.0.0.1:3211");
  expect(convexSiteUrl({ NEXT_PUBLIC_CONVEX_URL: "https://cheerful-crow-480.convex.cloud" })).toBe("https://cheerful-crow-480.convex.site");
  expect(convexSiteUrl({ NEXT_PUBLIC_CONVEX_URL: "http://127.0.0.1:3210" })).toBeNull();
});

test("a storefront write fails closed without the bearer and never calls Convex", async () => {
  const fetchImpl = vi.fn();
  await expect(
    storefrontCommand("shipstation.labels", { labels: [] }, { NEXT_PUBLIC_CONVEX_URL: "https://x.convex.cloud" }, fetchImpl),
  ).rejects.toMatchObject({ code: "not_configured" });
  expect(fetchImpl).not.toHaveBeenCalled();
});

test("a storefront write sends the bearer and returns the command result, or raises its refusal", async () => {
  const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer secret");
    const body = JSON.parse(String(init.body));
    if (body.command === "shipstation.labels") return Response.json({ ok: true, result: { applied: 1, unmatched: 0 } });
    return Response.json({ ok: false, error: { code: "no_storefront", message: "THS storefront is not configured." } }, { status: 422 });
  });
  const env = { CONVEX_SITE_URL: "https://x.convex.site", STOREFRONT_COMMAND_BEARER: "secret" };
  await expect(storefrontCommand("shipstation.labels", { labels: [] }, env, fetchImpl as unknown as typeof fetch)).resolves.toEqual({
    applied: 1,
    unmatched: 0,
  });
  expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://x.convex.site/storefront/command");
  await expect(
    storefrontCommand(
      "checkout.accept",
      {
        clerkUserId: "u",
        email: "a@b.c",
        squarePaymentId: "p",
        total: 1,
        environment: "sandbox",
        billing: { firstName: "A", lastName: "B", address1: "1", city: "c", state: "s", postcode: "1", country: "US" },
        shipping: { firstName: "A", lastName: "B", address1: "1", city: "c", state: "s", postcode: "1", country: "US" },
        lineItems: [],
      },
      env,
      fetchImpl as unknown as typeof fetch,
    ),
  ).rejects.toMatchObject({ code: "no_storefront" });
});
