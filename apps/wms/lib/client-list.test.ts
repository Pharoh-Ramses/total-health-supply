import { describe, expect, it } from "vitest";

import { backTo, clientHref, clientsHref } from "./client-list";

describe("clientHref", () => {
  it("carries the list it came from, and opens the Rx panel under an Rx filter", () => {
    const list = clientsHref("all", "license_needed", "");
    expect(list).toBe("/clients?rx=license_needed");
    expect(clientHref("c1", list, "license_needed")).toBe(
      "/clients/c1?from=%2Fclients%3Frx%3Dlicense_needed#rx-approval",
    );
    expect(clientHref("c1", "/clients", "any")).toBe("/clients/c1");
  });
});

describe("backTo", () => {
  it("returns to the worklist by name", () => {
    expect(backTo("/clients?rx=license_needed")).toEqual({
      href: "/clients?rx=license_needed",
      label: "Back to License needed",
    });
    expect(backTo("/clients?show=declined&rx=expired&q=acme")).toEqual({
      href: "/clients?show=declined&rx=expired&q=acme",
      label: "Back to Expired",
    });
    expect(backTo("/clients?show=pending")).toEqual({
      href: "/clients?show=pending",
      label: "Back to Pending",
    });
    expect(backTo("/requests?show=membership&type=rx")).toEqual({
      href: "/requests?show=membership&type=rx",
      label: "Back to Approvals & Pricing",
    });
  });

  it("never leaves the WMS lists", () => {
    expect(backTo(null)).toEqual({ href: "/clients", label: "Clients" });
    expect(backTo("https://evil.test/clients?rx=expired")).toEqual({
      href: "/clients",
      label: "Clients",
    });
    expect(backTo("//evil.test/clients")).toEqual({
      href: "/clients",
      label: "Clients",
    });
    expect(backTo("/clients?rx=bogus&show=nope").href).toBe("/clients");
  });
});
