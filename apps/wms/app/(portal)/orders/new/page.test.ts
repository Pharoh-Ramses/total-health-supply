// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished, vi } from "vitest";

import NewOrder from "./page";

const runCommand = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions", () => ({ runCommand }));
vi.mock("convex/react", () => ({
  useQuery: () => [
    { _id: "a", slug: "north", name: "North" },
    { _id: "b", slug: "south", name: "South" },
  ],
}));

async function renderForm(products: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(() => root.unmount());
    runCommand.mockReset();
    vi.unstubAllGlobals();
  });
  await act(() => root.render(createElement(NewOrder)));
  const form = container.querySelector("form")!;
  form.querySelector("select")!.value = "north";
  for (const input of form.querySelectorAll("input")) {
    input.value ||= input.name;
  }
  form.querySelector("textarea")!.value = products;
  return { container, form };
}

it.each([
  "ABC,1,000",
  "ABC,2,extra",
  "ABC,2,",
  "ABC",
  "   ,1",
  "ABC, ",
  "ABC,0",
  "ABC,-1",
  "ABC,+1",
  "ABC,1.0",
  "ABC,1e3",
  "ABC,0x10",
  "ABC,9007199254740992",
])(
  "flags the invalid product line %s without sending any items",
  async (line) => {
    const { container, form } = await renderForm(`\nGOOD,2\n${line}`);
    await act(async () => form.requestSubmit());
    expect(runCommand).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(
      /line 3/i,
    );
  },
);

it("asks for a product when the input is all whitespace", async () => {
  const { container, form } = await renderForm("  \n  ");
  await act(async () => form.requestSubmit());
  expect(runCommand).not.toHaveBeenCalled();
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(
    /at least one product/i,
  );
});

it("links to an existing order without claiming a new one was saved", async () => {
  runCommand.mockResolvedValue({
    ok: true,
    result: { kind: "existing", orderId: "prior" },
  });
  const { container, form } = await renderForm("ABC,1");
  await act(async () => form.requestSubmit());
  const status = container.querySelector('[role="status"]')!;
  expect(status.textContent).toMatch(/already exists/i);
  expect(status.textContent).not.toContain("saved as unpaid");
  expect(status.querySelector("a")?.getAttribute("href")).toBe("/orders/prior");
  expect(status.querySelector("a")?.textContent).toBe("Open existing order");

  form.querySelector("textarea")!.value = "ABC,2,extra";
  await act(async () => form.requestSubmit());
  expect(runCommand).toHaveBeenCalledTimes(1);
  expect(container.querySelector('[role="status"], a')).toBeNull();
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(
    /line 1/i,
  );
});

it("clears the created order message and link when the form changes", async () => {
  runCommand.mockResolvedValue({
    ok: true,
    result: { kind: "created", orderId: "created-1" },
  });
  const { container, form } = await renderForm(
    "\n ABC , 02 \r\nDEF,9007199254740991\n ",
  );
  await act(async () => form.requestSubmit());
  expect(runCommand).toHaveBeenCalledWith(
    "order.createManual",
    expect.objectContaining({
      storefrontSlug: "north",
      externalOrderId: "reference",
      items: [
        { sku: "ABC", quantity: 2 },
        { sku: "DEF", quantity: Number.MAX_SAFE_INTEGER },
      ],
    }),
  );
  expect(container.textContent).toContain("Order saved as unpaid.");
  expect(container.querySelector("a")?.textContent).toBe("Open created order");
  expect(container.querySelector("a")?.getAttribute("href")).toBe(
    "/orders/created-1",
  );
  const storefront = form.querySelector("select")!;
  storefront.value = "south";
  await act(() => {
    storefront.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(container.querySelector('[role="status"], a')).toBeNull();
});

it("clears the previous link during a retry and shows only the new error", async () => {
  const retry = Promise.withResolvers();
  runCommand
    .mockResolvedValueOnce({
      ok: true,
      result: { kind: "existing", orderId: "prior" },
    })
    .mockReturnValueOnce(retry.promise);
  const { container, form } = await renderForm("ABC,1");
  await act(async () => form.requestSubmit());
  expect(container.querySelector("a")?.textContent).toBe("Open existing order");

  await act(async () => form.requestSubmit());
  expect(container.querySelector('[role="status"], a')).toBeNull();
  expect(form.querySelector("[name]:enabled, button:enabled")).toBeNull();

  await act(async () =>
    retry.resolve({ ok: false, message: "Storefront paused." }),
  );
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "Storefront paused.",
  );
  expect(container.querySelector("a")).toBeNull();
  expect(form.querySelector("textarea")?.disabled).toBe(false);
});
