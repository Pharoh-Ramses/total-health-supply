import { describe, expect, it } from "vitest";

import { readTrail, trailHref, type PageTrail } from "./page-trail";

function trailOf(query: string, key = "after"): PageTrail {
  return readTrail(new URLSearchParams(query), key);
}

function turn(url: string, key: string, to: (trail: PageTrail) => PageTrail) {
  const parsed = new URL(url, "https://wms.test");
  return trailHref({
    pathname: parsed.pathname,
    params: parsed.searchParams,
    key,
    trail: to(readTrail(parsed.searchParams, key)),
  });
}

describe("page trail", () => {
  it("is the first page when the URL has no cursor", () => {
    expect(trailOf("")).toEqual([]);
    expect(trailOf("queue=exception")).toEqual([]);
  });

  it("ignores empty cursors from a hand-edited link", () => {
    expect(trailOf("after=&after=b&after=")).toEqual(["b"]);
  });

  it("walks Next, Next, Previous and back to the first page", () => {
    const next = (cursor: string) => (trail: PageTrail) =>
      readTrail(
        new URLSearchParams([
          ...trail.map((c) => ["after", c]),
          ["after", cursor],
        ]),
        "after",
      );
    const page2 = turn("/orders?queue=exception", "after", next("c1"));
    expect(page2).toBe("/orders?queue=exception&after=c1");
    const page3 = turn(page2, "after", next("c2"));
    expect(page3).toBe("/orders?queue=exception&after=c1&after=c2");
    expect(trailOf(new URL(page3, "https://wms.test").search)).toEqual([
      "c1",
      "c2",
    ]);
    const back = turn(page3, "after", (trail) => trail.slice(0, -1));
    expect(back).toBe(page2);
    expect(turn(back, "after", () => [])).toBe("/orders?queue=exception");
  });

  it("keeps a second list's position when the first one turns", () => {
    const url = "/inventory/sku1?ordersAfter=o1&movesAfter=m1&movesAfter=m2";
    const orders = turn(url, "ordersAfter", () => []);
    expect(
      new URL(orders, "https://wms.test").searchParams.getAll("movesAfter"),
    ).toEqual(["m1", "m2"]);
    expect(
      trailOf(new URL(orders, "https://wms.test").search, "ordersAfter"),
    ).toEqual([]);
  });

  it("round-trips cursors that need escaping", () => {
    const cursor = 'a+b/c=d&e?f#g "h"';
    const href = turn("/receiving", "after", () =>
      readTrail(new URLSearchParams([["after", cursor]]), "after"),
    );
    expect(trailOf(new URL(href, "https://wms.test").search)).toEqual([cursor]);
  });

  it("drops the whole query when the last parameter goes", () => {
    expect(turn("/receiving?after=c1", "after", () => [])).toBe("/receiving");
  });
});
