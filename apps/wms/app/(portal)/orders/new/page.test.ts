// @vitest-environment jsdom

import { api } from "@ths/backend/api";
import { getFunctionName, type FunctionArgs } from "convex/server";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished, vi } from "vitest";

import NewOrder from "./page";

const runCommand = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions", () => ({ runCommand }));

const inventory = [
  {
    skuId: "1",
    sku: "ABC",
    title: "Gauze pads",
    status: "active",
    onHand: 10,
    available: 6,
  },
  {
    skuId: "2",
    sku: "DEF",
    title: "Gauze roll",
    status: "active",
    onHand: 3,
    available: 0,
  },
];

let searchingBySku = false;
vi.mock("convex/react", () => ({
  useQuery(
    query: typeof api.inventory.inventoryPage,
    args: FunctionArgs<typeof query> | "skip",
  ) {
    if (args === "skip") return undefined;
    if (getFunctionName(query) === getFunctionName(api.storefronts.list)) {
      return [
        { _id: "a", slug: "north", name: "North" },
        { _id: "b", slug: "south", name: "South" },
      ];
    }
    const { search = "", searchBy } = args;
    if (searchingBySku && searchBy === "sku") return undefined;
    return {
      page: inventory.filter((row) =>
        searchBy === "name"
          ? row.title.toLowerCase().includes(search.toLowerCase())
          : row.sku.startsWith(search),
      ),
    };
  },
}));

async function type(input: HTMLInputElement, text: string) {
  await act(() => {
    input.focus();
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(input: HTMLInputElement, key: string) {
  await act(() => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
}

async function renderForm() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const refresh = () => act(() => root.render(createElement(NewOrder)));
  onTestFinished(async () => {
    await act(() => root.unmount());
    container.remove();
    searchingBySku = false;
    runCommand.mockReset();
    vi.unstubAllGlobals();
  });
  await refresh();
  const form = container.querySelector("form")!;
  form.querySelector("select")!.value = "north";
  for (const input of form.querySelectorAll<HTMLInputElement>("input[name]")) {
    input.value ||= input.name;
  }
  const picker = form.querySelector<HTMLInputElement>('[role="combobox"]')!;
  const create = form.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  )!;
  const quantity = (sku: string) =>
    form.querySelector<HTMLInputElement>(
      `input[aria-label="Quantity for ${sku}"]`,
    )!;
  async function add(sku: string) {
    await type(picker, sku);
    await press(picker, "Enter");
    return quantity(sku);
  }
  const submit = () => act(async () => form.requestSubmit());
  return { container, form, picker, create, quantity, add, submit, refresh };
}

it("waits for both name and SKU matches before allowing a selection", async () => {
  const { picker, form, quantity, refresh } = await renderForm();
  searchingBySku = true;
  await type(picker, "gauze");
  expect(form.querySelector('[role="option"]')).toBeNull();
  await press(picker, "ArrowDown");
  await press(picker, "Enter");
  expect(picker.value).toBe("gauze");
  searchingBySku = false;
  await refresh();
  await press(picker, "ArrowDown");
  await press(picker, "Enter");
  expect(quantity("DEF")).toBe(document.activeElement);
});

it("updates free stock while editing and avoids counting the saved order against itself", async () => {
  const { form, add, submit, refresh } = await renderForm();
  const qty = await add("ABC");
  const original = inventory[0];
  onTestFinished(() => {
    inventory[0] = original;
  });
  await type(qty, "6");
  inventory[0] = { ...original, available: 5 };
  await refresh();
  expect(form.textContent).toContain("Short by 1");
  await type(qty, "5");
  runCommand.mockResolvedValue({
    ok: true,
    result: { kind: "created", orderId: "new" },
  });
  await submit();
  inventory[0] = { ...original, available: 0 };
  await refresh();
  expect(form.textContent).toContain("Order saved as unpaid");
  expect(form.textContent).not.toContain("Short by");
  await type(qty, "2");
  expect(form.textContent).toContain("Short by 2");
});

it("adds by name or SKU, selects the quantity and reuses duplicate rows", async () => {
  const { form, picker, create, quantity, add, submit } = await renderForm();
  expect(create.disabled).toBe(true);
  expect(form.textContent).toMatch(/at least one product/i);
  await submit();
  expect(runCommand).not.toHaveBeenCalled();

  await type(picker, "pads");
  const match = form.querySelector('[role="option"]')!;
  expect(match.textContent).toContain("Gauze pads");
  await act(() => {
    match.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
  });
  const qty = quantity("ABC");
  const row = qty.closest("tr")!;
  expect(row.textContent).toContain("Gauze pads");
  expect(row.textContent).toContain("ABC");
  expect(row.textContent).toContain("Free stock6");
  expect(document.activeElement).toBe(qty);
  expect(qty.value).toBe("1");
  expect([qty.selectionStart, qty.selectionEnd]).toEqual([0, 1]);
  expect(create.disabled).toBe(false);
  await type(qty, "5");
  await press(qty, "Enter");
  expect(document.activeElement).toBe(picker);
  expect(picker.value).toBe("");

  await add("ABC");
  expect(document.activeElement).toBe(qty);
  expect(qty.value).toBe("5");
  expect(form.querySelectorAll('input[inputmode="numeric"]')).toHaveLength(1);

  await act(() => row.querySelector("button")!.click());
  expect(quantity("ABC")).toBeNull();
  expect(document.activeElement).toBe(picker);
  expect(create.disabled).toBe(true);
  await submit();
  expect(runCommand).not.toHaveBeenCalled();
});

it.each([
  "",
  "  ",
  "1,000",
  "0",
  "-1",
  "+1",
  "1.0",
  "1e3",
  "0x10",
  "9007199254740992",
])(
  "blocks the whole order for invalid quantity %j and allows correction",
  async (text) => {
    const { create, add, submit } = await renderForm();
    await add("ABC");
    const qty = await add("DEF");
    await type(qty, text);
    expect(qty.getAttribute("aria-invalid")).toBe("true");
    expect(
      qty.closest("tr")!.querySelector('[role="alert"]')?.textContent,
    ).toMatch(/whole number|too large/i);
    expect(create.disabled).toBe(true);
    await submit();
    expect(runCommand).not.toHaveBeenCalled();
    await type(qty, "2");
    expect(create.disabled).toBe(false);
    expect(qty.closest("tr")!.querySelector('[role="alert"]')).toBeNull();
  },
);

it("keeps an unselected search from being silently dropped on blur or submit", async () => {
  const { form, picker, create, add, submit } = await renderForm();
  await add("ABC");
  await type(picker, "roll");
  expect(create.disabled).toBe(true);
  await submit();
  await act(() => picker.blur());
  expect(picker.value).toBe("roll");
  expect(form.textContent).toContain("clear the search");
  await submit();
  expect(runCommand).not.toHaveBeenCalled();
  await act(() =>
    form.querySelector<HTMLButtonElement>("tr:last-child button")!.click(),
  );
  expect(create.disabled).toBe(false);
  expect(picker.value).toBe("");
  await type(picker, "missing");
  await press(picker, "Escape");
  expect(create.disabled).toBe(false);
});

it("links to an existing order and clears the link on quantity changes", async () => {
  runCommand.mockResolvedValue({
    ok: true,
    result: { kind: "existing", orderId: "prior" },
  });
  const { container, add, submit } = await renderForm();
  const qty = await add("ABC");
  await submit();
  const status = container.querySelector('[role="status"]')!;
  expect(status.textContent).toMatch(/already exists/i);
  expect(status.textContent).not.toContain("saved as unpaid");
  expect(status.querySelector("a")?.getAttribute("href")).toBe("/orders/prior");
  expect(status.querySelector("a")?.textContent).toBe("Open existing order");

  await type(qty, "2.5");
  await submit();
  expect(runCommand).toHaveBeenCalledTimes(1);
  expect(container.querySelector('[role="status"], a')).toBeNull();
});

it("sends selected SKUs even when stock is short and clears the created link on changes", async () => {
  runCommand.mockResolvedValue({
    ok: true,
    result: { kind: "created", orderId: "created-1" },
  });
  const { container, form, picker, quantity, create, add, submit } =
    await renderForm();
  await type(await add("ABC"), "02");
  await type(picker, "gauze");
  await press(picker, "ArrowDown");
  await press(picker, "Enter");
  const second = quantity("DEF");
  expect(document.activeElement).toBe(second);
  expect(second.closest("tr")!.textContent).toContain("Short by 1");
  await type(second, "9007199254740991");
  expect(create.disabled).toBe(false);
  await submit();
  expect(runCommand).toHaveBeenCalledWith("order.createManual", {
    storefrontSlug: "north",
    externalOrderId: "reference",
    shipToName: "name",
    shipToAddress1: "address",
    shipToCity: "city",
    shipToState: "state",
    shipToPostcode: "zip",
    shipToCountry: "US",
    items: [
      { sku: "ABC", quantity: 2 },
      { sku: "DEF", quantity: Number.MAX_SAFE_INTEGER },
    ],
  });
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
  const { container, form, picker, add, submit } = await renderForm();
  const qty = await add("ABC");
  await submit();
  expect(container.querySelector("a")?.textContent).toBe("Open existing order");

  await submit();
  expect(container.querySelector('[role="status"], a')).toBeNull();
  expect(
    form.querySelector("select:enabled, input:enabled, button:enabled"),
  ).toBeNull();
  await submit();
  expect(runCommand).toHaveBeenCalledTimes(2);

  await act(async () =>
    retry.resolve({ ok: false, message: "Storefront paused." }),
  );
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "Storefront paused.",
  );
  expect(container.querySelector("a")).toBeNull();
  expect(picker.disabled).toBe(false);
  expect(qty.disabled).toBe(false);
  expect(qty.value).toBe("1");
});
