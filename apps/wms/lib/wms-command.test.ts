import { expect, test, vi } from "vitest";

import type { WmsActor } from "@/lib/require-wms-access";
import { wmsCommand } from "@/lib/wms-command";

const actor = {
  userId: "user_1",
  orgId: "org_1",
  orgSlug: "admin",
} as unknown as WmsActor;

test("a staff command refuses to run without the bearer and makes no request", async () => {
  const fetchImpl = vi.fn();
  const result = await wmsCommand(
    actor,
    "product.archive",
    { skuId: "x" as never },
    { NEXT_PUBLIC_CONVEX_SITE_URL: "https://x.convex.site" },
    fetchImpl,
  );
  expect(result).toMatchObject({ ok: false, code: "not_configured" });
  expect(fetchImpl).not.toHaveBeenCalled();
});

test("a staff command sends the bearer and actor, and passes refusals back as data", async () => {
  const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer secret",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      command: "stock.setCount",
      args: { skuId: "s", expectedMovementId: null, onHand: 1, reason: "r" },
      actor: { userId: "user_1", orgId: "org_1" },
    });
    return Response.json(
      {
        ok: false,
        error: {
          code: "below_reserved",
          message: "On hand cannot go below the 2 reserved for orders.",
        },
      },
      { status: 422 },
    );
  });
  const result = await wmsCommand(
    actor,
    "stock.setCount",
    { skuId: "s" as never, expectedMovementId: null, onHand: 1, reason: "r" },
    {
      NEXT_PUBLIC_CONVEX_SITE_URL: "https://x.convex.site/",
      WMS_COMMAND_BEARER: "secret",
    },
    fetchImpl as unknown as typeof fetch,
  );
  expect(fetchImpl.mock.calls[0]?.[0]).toBe(
    "https://x.convex.site/wms/command",
  );
  expect(result).toEqual({
    ok: false,
    code: "below_reserved",
    message: "On hand cannot go below the 2 reserved for orders.",
  });
});
