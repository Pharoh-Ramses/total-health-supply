import { describe, expect, it } from "vitest";

import {
  shipstationHandoffStatus,
  type ShipstationHandoffInput,
} from "./shipstation-status";

const base: ShipstationHandoffInput = {
  jobKind: null,
  legacySent: false,
  paid: false,
  orderStatus: "received",
  queue: "awaiting_payment",
  exceptionKind: null,
  hasUnmetStock: true,
};

describe("shipstationHandoffStatus", () => {
  it("uses the active ShipStation job state when present", () => {
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: true,
        hasUnmetStock: false,
        queue: "in_shipstation",
        jobKind: "created",
      }),
    ).toBe("created");
  });

  it("reports legacy shipments created before this workflow", () => {
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: true,
        hasUnmetStock: false,
        legacySent: true,
      }),
    ).toBe("created before this workflow");
  });

  it("reports waiting for payment and stock when unpaid with unmet stock", () => {
    expect(shipstationHandoffStatus(base)).toBe(
      "waiting for payment and stock",
    );
  });

  it("reports waiting for payment only when unpaid with stock already reserved", () => {
    expect(
      shipstationHandoffStatus({ ...base, hasUnmetStock: false }),
    ).toBe("waiting for payment");
  });

  it("reports waiting for stock only after payment is confirmed", () => {
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: true,
        queue: "awaiting_stock",
        hasUnmetStock: true,
      }),
    ).toBe("waiting for stock");
  });

  it("reports waiting for product weights on missing_measurements exception", () => {
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: true,
        hasUnmetStock: false,
        queue: "exception",
        exceptionKind: "missing_measurements",
      }),
    ).toBe("waiting for product weights");
  });

  it("reports paused for other exceptions", () => {
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: true,
        hasUnmetStock: false,
        queue: "exception",
        exceptionKind: "legacy_sent_short",
      }),
    ).toBe("paused for an exception");
  });

  it("reports ready to send when paid, stocked, and without job", () => {
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: true,
        hasUnmetStock: false,
        queue: "ready_to_send",
      }),
    ).toBe("ready to send");
  });

  it("reports closed order states accurately", () => {
    expect(
      shipstationHandoffStatus({
        ...base,
        orderStatus: "cancelled",
        queue: "cancelled",
      }),
    ).toBe("cancelled");
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: true,
        hasUnmetStock: false,
        orderStatus: "shipped",
        queue: "dispatched",
      }),
    ).toBe("already dispatched");
  });

  it("reports waiting for stock or ready to send for unpaid Net 30 orders released for fulfillment", () => {
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: false,
        releasedForFulfillment: true,
        queue: "awaiting_stock",
        hasUnmetStock: true,
      }),
    ).toBe("waiting for stock");
    expect(
      shipstationHandoffStatus({
        ...base,
        paid: false,
        releasedForFulfillment: true,
        queue: "ready_to_send",
        hasUnmetStock: false,
      }),
    ).toBe("ready to send");
  });
});
