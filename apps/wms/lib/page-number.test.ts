import { describe, expect, it } from "vitest";

import { pageAt } from "./page-number";

function at(url: string, total: number | undefined, size = 50, key = "page") {
  const parsed = new URL(url, "https://wms.test");
  return pageAt({
    pathname: parsed.pathname,
    params: parsed.searchParams,
    key,
    size,
    total,
  });
}

describe("page number", () => {
  it("starts on page 1 with no Previous", () => {
    expect(at("/clients", 148)).toEqual({
      number: 1,
      start: 0,
      first: "/clients",
      previous: null,
      next: "/clients?page=2",
    });
  });

  it("walks to the last page, which has no Next", () => {
    const page2 = at("/clients?page=2", 148);
    expect(page2.start).toBe(50);
    expect(page2.previous).toBe("/clients");
    expect(page2.next).toBe("/clients?page=3");
    const page3 = at(page2.next!, 148);
    expect(page3.number).toBe(3);
    expect(page3.start).toBe(100);
    expect(page3.previous).toBe("/clients?page=2");
    expect(page3.next).toBeNull();
  });

  it("clamps a page past the end to the last page", () => {
    const spot = at("/clients?page=99", 148);
    expect(spot.number).toBe(3);
    expect(spot.start).toBe(100);
    expect(spot.previous).toBe("/clients?page=2");
    expect(spot.next).toBeNull();
  });

  it("reads a missing, non-numeric, or zero page as page 1", () => {
    for (const url of [
      "/clients?page=",
      "/clients?page=abc",
      "/clients?page=0",
      "/clients?page=-2",
      "/clients?page=1.5",
    ]) {
      expect(at(url, 148).number, url).toBe(1);
    }
  });

  it("is one empty page when there are no rows", () => {
    const spot = at("/clients?page=4", 0);
    expect(spot.number).toBe(1);
    expect(spot.start).toBe(0);
    expect(spot.previous).toBeNull();
    expect(spot.next).toBeNull();
  });

  it("ends exactly on a full page", () => {
    expect(at("/clients?page=2", 100).next).toBeNull();
    expect(at("/clients?page=2", 101).next).toBe("/clients?page=3");
  });

  it("keeps every other parameter when it turns", () => {
    const spot = at("/clients/c1?tab=prices&page=2", 60, 25);
    expect(spot.first).toBe("/clients/c1?tab=prices");
    expect(spot.previous).toBe("/clients/c1?tab=prices");
    expect(spot.next).toBe("/clients/c1?tab=prices&page=3");
  });

  it("turns only its own key", () => {
    const spot = at("/x?page=2&ordersPage=4", 100, 10, "ordersPage");
    expect(spot.number).toBe(4);
    expect(spot.next).toBe("/x?page=2&ordersPage=5");
    expect(spot.first).toBe("/x?page=2");
  });

  it("keeps the asked page and offers no Next before rows arrive", () => {
    const spot = at("/clients?q=range&page=2", undefined);
    expect(spot.number).toBe(2);
    expect(spot.previous).toBe("/clients?q=range");
    expect(spot.next).toBeNull();
  });
});
