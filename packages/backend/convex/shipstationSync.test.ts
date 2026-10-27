import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import schema from "./schema";
import {
  buildShipStationShipmentBody,
  readShipStationId,
  shipStationCreateShipmentsUrl,
  type ShipStationPushInput,
} from "./shipstationSync";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const shipTo = {
  shipToName: "Ada Lovelace",
  shipToAddress1: "1 Market St",
  shipToCity: "San Francisco",
  shipToState: "CA",
  shipToPostcode: "94105",
};

const savedEnv = {
  key: process.env.SHIPSTATION_API_KEY,
  url: process.env.SHIPSTATION_API_URL,
  store: process.env.SHIPSTATION_STORE_ID,
  warehouse: process.env.SHIPSTATION_WAREHOUSE_ID,
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete process.env.SHIPSTATION_TEST_SCHEDULE;
  restoreEnv("SHIPSTATION_API_KEY", savedEnv.key);
  restoreEnv("SHIPSTATION_API_URL", savedEnv.url);
  restoreEnv("SHIPSTATION_STORE_ID", savedEnv.store);
  restoreEnv("SHIPSTATION_WAREHOUSE_ID", savedEnv.warehouse);
});

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

function clearShipStationEnv() {
  delete process.env.SHIPSTATION_API_KEY;
  delete process.env.SHIPSTATION_API_URL;
  delete process.env.SHIPSTATION_STORE_ID;
  delete process.env.SHIPSTATION_WAREHOUSE_ID;
}

const baseOrder: ShipStationPushInput = {
  externalOrderId: "NS-1001",
  orderDate: "2026-10-26T12:00:00.000Z",
  shipToName: "Ada Lovelace",
  shipToAddress1: "1 Market St",
  shipToAddress2: "Suite 2",
  shipToCity: "San Francisco",
  shipToState: "CA",
  shipToPostcode: "94105",
  shipToCountry: "US",
  lines: [
    {
      sku: "GLV-NIT-300",
      title: "Nitrile exam gloves, 300/box",
      quantity: 2,
      sellUnitPrice: 12.5,
      wholesaleUnitPrice: 9.1,
      procureQty: 0,
      weightOz: 2,
    },
    {
      sku: "GAU-4X4-100",
      title: "Gauze",
      quantity: 3,
      wholesaleUnitPrice: 3.4,
      procureQty: 3,
    },
  ],
};

test("shipment payload uses the external id, sell price, and procure SKUs", () => {
  const payload = buildShipStationShipmentBody(baseOrder, {
    storeId: "se-store",
    warehouseId: "se-warehouse",
  });
  const shipment = payload.shipments[0];

  expect(shipment?.external_shipment_id).toBe("NS-1001");
  expect(shipment?.shipment_number).toBe("NS-1001");
  expect(shipment?.external_order_id).toBe("NS-1001");
  expect(shipment?.validate_address).toBe("no_validation");
  expect(shipment?.ship_to).toEqual({
    name: "Ada Lovelace",
    address_line1: "1 Market St",
    address_line2: "Suite 2",
    city_locality: "San Francisco",
    state_province: "CA",
    postal_code: "94105",
    country_code: "US",
    address_residential_indicator: "unknown",
  });
  expect(shipment?.items).toEqual([
    {
      external_order_item_id: "1:GLV-NIT-300",
      sku: "GLV-NIT-300",
      name: "Nitrile exam gloves, 300/box",
      quantity: 2,
      unit_price: 12.5,
    },
    {
      external_order_item_id: "2:GAU-4X4-100",
      sku: "GAU-4X4-100",
      name: "Gauze",
      quantity: 3,
      unit_price: 3.4,
    },
  ]);
  expect(shipment?.packages).toEqual([
    { weight: { value: 4, unit: "ounce" } },
  ]);
  expect(shipment?.internal_notes).toBe("Procure: GAU-4X4-100 x3");
  expect(shipment?.store_id).toBe("se-store");
  expect(shipment?.warehouse_id).toBe("se-warehouse");
});

test("shipment payload omits procure notes and store id when they are absent", () => {
  const payload = buildShipStationShipmentBody(
    {
      ...baseOrder,
      shipToAddress2: "  ",
      shipToCountry: "",
      lines: [
        {
          sku: "GLV-NIT-300",
          title: "Gloves",
          quantity: 1,
          wholesaleUnitPrice: 9.1,
          procureQty: 0,
        },
      ],
    },
    { storeId: null, warehouseId: "  " },
  );
  const shipment = payload.shipments[0];

  expect(shipment?.ship_to.address_line2).toBeUndefined();
  expect(shipment?.ship_to.country_code).toBe("US");
  expect(shipment?.items[0]?.unit_price).toBe(9.1);
  expect(shipment?.packages).toEqual([{ weight: { value: 1, unit: "ounce" } }]);
  expect(shipment?.internal_notes).toBeUndefined();
  expect(shipment?.store_id).toBeUndefined();
  expect(shipment?.warehouse_id).toBeUndefined();
  expect(readShipStationId(undefined)).toBeNull();
  expect(readShipStationId("  ")).toBeNull();
  expect(readShipStationId("se-15")).toBe("se-15");
  expect(shipStationCreateShipmentsUrl(undefined)).toBe(
    "https://api.shipstation.com/v2/shipments",
  );
  expect(shipStationCreateShipmentsUrl("https://api.shipstation.com/")).toBe(
    "https://api.shipstation.com/v2/shipments",
  );
});

test("submit marks a new order pending and does not schedule a replay", async () => {
  clearShipStationEnv();
  process.env.SHIPSTATION_TEST_SCHEDULE = "1";
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SS-1",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 1, sellUnitPrice: 12.5 }],
  });
  const replay = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SS-1",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 1, sellUnitPrice: 12.5 }],
  });
  expect(replay).toBe(orderId);

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.shipstationSync).toBe("pending");
  expect(order?.shipstationOrderKey).toBe("NS-SS-1");

  const jobs = await t.run(async (ctx) => {
    return await ctx.db.system.query("_scheduled_functions").collect();
  });
  expect(jobs).toHaveLength(1);
  expect(jobs[0]?.name).toBe("shipstationSync:push");
});

test("push without credentials marks the order failed and does not call fetch", async () => {
  clearShipStationEnv();
  const fetchMock = vi.spyOn(globalThis, "fetch");
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SS-FAIL",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 1 }],
  });

  await t.action(internal.shipstationSync.push, { orderId });

  expect(fetchMock).not.toHaveBeenCalled();
  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.shipstationSync).toBe("failed");
  expect(order?.shipstationOrderId).toBeUndefined();
});

test("push stores the ShipStation shipment id when create shipments succeeds", async () => {
  clearShipStationEnv();
  process.env.SHIPSTATION_API_KEY = "unit-key";
  process.env.SHIPSTATION_STORE_ID = "se-store";
  process.env.SHIPSTATION_WAREHOUSE_ID = "se-warehouse";
  process.env.SHIPSTATION_API_URL = "https://api.shipstation.com";
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        has_errors: false,
        shipments: [{ shipment_id: "se-555", errors: null }],
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    ),
  );

  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SS-OK",
    ...shipTo,
    shipToAddress2: "Dock 4",
    items: [{ sku: "GLV-NIT-300", quantity: 2, sellUnitPrice: 12.5 }],
  });

  await t.action(internal.shipstationSync.push, { orderId });

  expect(fetchMock).toHaveBeenCalledOnce();
  const [url, init] = fetchMock.mock.calls[0] ?? [];
  expect(url).toBe("https://api.shipstation.com/v2/shipments");
  const headers = new Headers(init?.headers);
  expect(headers.get("api-key")).toBe("unit-key");
  const body = JSON.parse(String(init?.body));
  expect(body.shipments).toHaveLength(1);
  expect(body.shipments[0]).toMatchObject({
    external_shipment_id: "NS-SS-OK",
    shipment_number: "NS-SS-OK",
    external_order_id: "NS-SS-OK",
    store_id: "se-store",
    warehouse_id: "se-warehouse",
    packages: [{ weight: { value: 1, unit: "ounce" } }],
  });
  expect(body.shipments[0].internal_notes).toBeUndefined();
  expect(body.shipments[0].ship_to).toMatchObject({
    name: "Ada Lovelace",
    address_line1: "1 Market St",
    address_line2: "Dock 4",
  });
  expect(body.shipments[0].items).toEqual([
    {
      external_order_item_id: "1:GLV-NIT-300",
      sku: "GLV-NIT-300",
      name: "Nitrile exam gloves, 300/box",
      quantity: 2,
      unit_price: 12.5,
    },
  ]);

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.shipstationSync).toBe("synced");
  expect(order?.shipstationOrderId).toBe("se-555");
});

test("a failed create shipments response marks sync failed", async () => {
  clearShipStationEnv();
  process.env.SHIPSTATION_API_KEY = "unit-key";
  process.env.SHIPSTATION_WAREHOUSE_ID = "se-warehouse";
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 500 }));

  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SS-HTTP",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 1 }],
  });

  await t.action(internal.shipstationSync.push, { orderId });

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.shipstationSync).toBe("failed");
  expect(order?.shipstationOrderId).toBeUndefined();
});

test("a create shipments body with errors marks sync failed", async () => {
  clearShipStationEnv();
  process.env.SHIPSTATION_API_KEY = "unit-key";
  process.env.SHIPSTATION_WAREHOUSE_ID = "se-warehouse";
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        has_errors: true,
        shipments: [{ errors: [{ message: "warehouse_id is invalid" }] }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );

  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SS-ERR",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 1 }],
  });

  await t.action(internal.shipstationSync.push, { orderId });

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.shipstationSync).toBe("failed");
  expect(order?.shipstationOrderId).toBeUndefined();
});

test("shipment upsert matches order key first, then order number, and ships once", async () => {
  clearShipStationEnv();
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const keyOrderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "EXT-KEY",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 1 }],
  });
  const numberOrderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "EXT-NUM",
    ...shipTo,
    items: [{ sku: "GAU-4X4-100", quantity: 1 }],
  });

  const preferred = await t.mutation(api.shipstationSyncMutations.recordShipments, {
    shipments: [
      {
        shipstationShipmentId: "se-10",
        orderKey: "EXT-KEY",
        orderNumber: "EXT-NUM",
        carrierCode: "ups",
        trackingNumber: "1ZKEY",
        shipDate: "2026-10-26",
        voided: false,
      },
      {
        shipstationShipmentId: "se-11",
        orderKey: "EXT-KEY",
        carrierCode: "ups",
        trackingNumber: "1ZKEY-2",
        voided: false,
      },
    ],
  });
  expect(preferred).toEqual({ applied: 2, shipped: 1 });

  const keyed = await t.query(api.fulfillment.get, { orderId: keyOrderId });
  const numbered = await t.query(api.fulfillment.get, { orderId: numberOrderId });
  expect(keyed?.status).toBe("shipped");
  expect(numbered?.status).toBe("reserved");

  const updated = await t.mutation(api.shipstationSyncMutations.recordShipments, {
    shipments: [
      {
        shipstationShipmentId: "se-10",
        orderKey: "EXT-KEY",
        carrierCode: "fedex",
        trackingNumber: "1ZKEY-UPDATED",
        voided: false,
      },
    ],
  });
  expect(updated).toEqual({ applied: 1, shipped: 1 });

  const fallback = await t.mutation(api.shipstationSyncMutations.recordShipments, {
    shipments: [
      {
        shipstationShipmentId: "se-12",
        orderKey: "missing-key",
        orderNumber: "EXT-NUM",
        carrierCode: "stamps_com",
        trackingNumber: "9400",
        voided: false,
      },
    ],
  });
  expect(fallback).toEqual({ applied: 1, shipped: 1 });
  expect((await t.query(api.fulfillment.get, { orderId: numberOrderId }))?.status).toBe(
    "shipped",
  );

  const rows = await t.run(async (ctx) => {
    return await ctx.db.query("shipments").collect();
  });
  expect(rows).toHaveLength(3);
  expect(rows.find((row) => row.shipstationShipmentId === "se-10")).toMatchObject({
    orderId: keyOrderId,
    carrierCode: "fedex",
    trackingNumber: "1ZKEY-UPDATED",
    voided: false,
  });
  expect(rows.find((row) => row.shipstationShipmentId === "se-11")?.orderId).toBe(keyOrderId);
  expect(rows.find((row) => row.shipstationShipmentId === "se-12")).toMatchObject({
    orderId: numberOrderId,
    trackingNumber: "9400",
  });

  const shipMovements = await t.run(async (ctx) => {
    const movements = await ctx.db.query("inventoryMovements").collect();
    return movements.filter((row) => row.type === "ship");
  });
  expect(shipMovements).toHaveLength(2);
  expect(shipMovements.map((row) => row.fulfillmentOrderId).sort()).toEqual(
    [keyOrderId, numberOrderId].sort(),
  );
});

test("voided shipments are stored and do not ship the order", async () => {
  clearShipStationEnv();
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "EXT-VOID",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 1 }],
  });

  const result = await t.mutation(api.shipstationSyncMutations.recordShipments, {
    shipments: [
      {
        shipstationShipmentId: "se-70",
        orderKey: "EXT-VOID",
        carrierCode: "ups",
        trackingNumber: "VOIDME",
        shipDate: "2026-10-26",
        voided: true,
      },
    ],
  });
  expect(result).toEqual({ applied: 1, shipped: 0 });

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.status).toBe("reserved");
  const rows = await t.run(async (ctx) => ctx.db.query("shipments").collect());
  expect(rows).toMatchObject([
    {
      orderId,
      shipstationShipmentId: "se-70",
      trackingNumber: "VOIDME",
      carrierCode: "ups",
      voided: true,
    },
  ]);

  const shipMovements = await t.run(async (ctx) => {
    const movements = await ctx.db.query("inventoryMovements").collect();
    return movements.filter((row) => row.type === "ship");
  });
  expect(shipMovements).toHaveLength(0);
});

test("an unmatched shipment is rejected", async () => {
  clearShipStationEnv();
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  await expect(
    t.mutation(api.shipstationSyncMutations.recordShipments, {
      shipments: [
        {
          shipstationShipmentId: "se-99",
          orderKey: "missing",
          orderNumber: "also-missing",
          trackingNumber: "1Z",
        },
      ],
    }),
  ).rejects.toThrow(/No fulfillment order/);
});
