// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";

import OrderDetail from "./page";

const { runCommand, useQuery } = vi.hoisted(() => ({
  runCommand: vi.fn(),
  useQuery: vi.fn(),
}));
vi.mock("@/lib/actions", () => ({ runCommand }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "demo" }) }));
vi.mock("convex/react", () => ({ useQuery }));

async function order(status: string, exception?: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
    runCommand.mockReset();
  });
  useQuery.mockReturnValue({
    order: {
      status,
      externalOrderId: "DEMO-205",
      paymentStatus: "paid",
      exception: exception && { kind: exception },
    },
    view: {
      queue: exception ? "exception" : "in_shipstation",
      sendable: !exception,
    },
    storefrontOrderNumber: null,
    job: { state: { kind: "created" } },
    shipments: [],
    lines: [
      {
        _id: "gloves",
        skuId: "gloves",
        sku: "GLV",
        quantity: 3,
        reserved: 3,
        unmet: 0,
      },
    ],
  });
  await act(() => root.render(createElement(OrderDetail)));
  const button = (label: string) =>
    Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent === label,
    );
  return { container, button };
}

test("a shipment already in ShipStation can dispatch but cannot send again", async () => {
  const { button } = await order("reserved");
  expect(button("Send or retry ShipStation")?.disabled).toBe(true);
  expect(button("Mark dispatched")?.disabled).toBe(false);
});

test.each(["cancelled", "shipped"])(
  "%s lines no longer show active stock holds",
  async (status) => {
    const { container } = await order(status);
    const table = container.querySelector("table")!;
    expect(table.textContent).toContain("Ordered");
    expect(table.textContent).not.toMatch(/Reserved|Awaiting stock/);
  },
);

test("a payment still in progress does not report a successful cancellation", async () => {
  const { container, button } = await order("reserved");
  runCommand.mockResolvedValue({
    ok: true,
    result: { kind: "payment_in_flight" },
  });
  await act(async () => button("Cancel order")!.click());
  expect(container.textContent).toMatch(/payment.*reconcil/i);
  expect(container.textContent).not.toContain("Order cancelled.");
});

test("staff can record a late shipment void without cancelling a second time", async () => {
  const { container, button } = await order(
    "cancelled",
    "created_after_cancel",
  );
  expect(button("Cancel order")).toBeUndefined();
  const evidence =
    container.querySelector<HTMLInputElement>('input[name="note"]')!;
  evidence.value = "Void recorded for se-205";
  runCommand.mockResolvedValue({ ok: true, result: { kind: "cancelled" } });
  await act(async () => evidence.form!.requestSubmit());
  expect(runCommand).toHaveBeenCalledWith("order.confirmVoided", {
    orderId: "demo",
    note: "Void recorded for se-205",
  });
});

test("a stale cancellation request cannot prompt a void after dispatch", async () => {
  const { button } = await order("shipped", "needs_shipstation_void");
  expect(button("Cancel order")).toBeUndefined();
  expect(button("Confirm voided in ShipStation")).toBeUndefined();
});
