import { expect, test } from "vitest";
import { accountEntry, primaryNav } from "../lib/nav-config";

test("a signed-in shopper enters the dashboard directly", () => {
  expect(accountEntry("signed_in")).toEqual({
    type: "link",
    label: "Dashboard",
    href: "/account",
  });
});

test("a signed-out shopper gets one sign-in entry", () => {
  expect(accountEntry("signed_out")).toEqual({
    type: "link",
    label: "Sign in",
    href: "/sign-in",
  });
  expect(
    primaryNav.some((item) => item.type === "link" && item.href === "/sign-in"),
  ).toBe(false);
});

test("resolving authentication does not offer a signed-out destination", () => {
  expect(accountEntry("loading")).toBeNull();
});

test("shopping and care destinations remain available beside the account entry", () => {
  expect(primaryNav.map((item) => item.label)).toEqual([
    "Products",
    "Departments",
    "Care settings",
    "Contact",
  ]);
  expect(
    primaryNav.find(
      (item) => item.type === "dropdown" && item.label === "Care settings",
    ),
  ).toMatchObject({
    items: expect.arrayContaining([
      expect.objectContaining({ href: expect.stringMatching(/^\//) }),
    ]),
  });
});
