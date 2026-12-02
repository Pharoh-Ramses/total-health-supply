import { expect, test } from "vitest";
import {
  ORDER_HISTORY_STATUSES,
  orderHistoryHref,
  readOrderHistoryParams,
} from "../lib/commerce/order-history";

test("no params means the unfiltered first page", () => {
  expect(readOrderHistoryParams({})).toEqual({
    values: { q: "", status: "", from: "", to: "" },
    cursor: null,
    active: false,
    filter: {},
  });
});

test("search, status and whole-day dates become backend filters", () => {
  const query = readOrderHistoryParams({
    q: "  SQ-1A2B ",
    status: "processing",
    from: "2026-02-01",
    to: "2026-02-28",
    cursor: "123_456",
  });
  expect(query.values).toEqual({ q: "SQ-1A2B", status: "processing", from: "2026-02-01", to: "2026-02-28" });
  expect(query.cursor).toBe("123_456");
  expect(query.active).toBe(true);
  expect(query.filter).toEqual({
    search: "SQ-1A2B",
    status: "processing",
    from: new Date(2026, 1, 1).getTime(),
    to: new Date(2026, 2, 1).getTime() - 1,
  });
});

test("unknown statuses, impossible dates and repeated params are ignored safely", () => {
  const query = readOrderHistoryParams({
    q: ["gloves", "other"],
    status: "trash",
    from: "2026-02-30",
    to: "yesterday",
  });
  expect(query.values).toEqual({ q: "gloves", status: "", from: "", to: "" });
  expect(query.filter).toEqual({ search: "gloves" });
  expect(ORDER_HISTORY_STATUSES.map((status) => status.value)).not.toContain("trash");
  expect(ORDER_HISTORY_STATUSES.map((status) => status.value)).not.toContain("checkout-draft");
});

test("a reversed date range is swapped instead of matching nothing", () => {
  const query = readOrderHistoryParams({ from: "2026-03-10", to: "2026-03-01" });
  expect(query.values).toMatchObject({ from: "2026-03-01", to: "2026-03-10" });
  expect(query.filter.from).toBeLessThan(query.filter.to!);
});

test("search text is capped before it reaches the backend", () => {
  expect(readOrderHistoryParams({ q: "x".repeat(500) }).filter.search).toHaveLength(100);
});

test("page links keep the active filters and drop empty ones", () => {
  const values = { q: "glv nit", status: "", from: "2026-01-01", to: "" };
  expect(orderHistoryHref(values)).toBe("/account/orders?q=glv+nit&from=2026-01-01");
  expect(orderHistoryHref(values, "1_2")).toBe("/account/orders?q=glv+nit&from=2026-01-01&cursor=1_2");
  expect(orderHistoryHref({ q: "", status: "", from: "", to: "" })).toBe("/account/orders");
});
