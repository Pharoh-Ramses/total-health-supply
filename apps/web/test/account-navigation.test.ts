import { expect, test } from "vitest";
import { footerAccountLinks } from "../lib/footer-config";
import { accountEntry, becomeMemberEntry, primaryNav } from "../lib/nav-config";

test("a signed-in shopper enters the dashboard directly", () => {
  expect(accountEntry("signed_in")).toEqual({
    type: "link",
    label: "Dashboard",
    href: "/account",
  });
});

test("a signed-out shopper gets sign-in and member signup entries", () => {
  expect(accountEntry("signed_out")).toEqual({
    type: "link",
    label: "Sign in",
    href: "/sign-in",
  });
  expect(becomeMemberEntry).toEqual({
    type: "link",
    label: "Become a member",
    href: "/sign-up?redirect_url=/welcome",
  });
  expect(
    primaryNav.some((item) => item.type === "link" && item.href === "/sign-in"),
  ).toBe(false);
});

test("footer account links point shoppers to membership signup with no dead labels", () => {
  expect(footerAccountLinks).toContainEqual({
    label: "Become a member",
    href: "/sign-up?redirect_url=/welcome",
  });
  expect(footerAccountLinks.every((link) => Boolean(link.href))).toBe(true);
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

test("every purchasing page has a phone tab label and no settings page needs one", async () => {
  const { accountNavigation } = await import("../lib/commerce/account-navigation");
  const purchasing = accountNavigation.filter((link) => link.group === "Purchasing");
  expect(purchasing.map((link) => link.short)).toEqual(["Overview", "Products", "Orders", "Auto-reorders"]);
  expect(purchasing.every((link) => (link.short ?? "").length <= 13)).toBe(true);
  expect(accountNavigation.filter((link) => link.group !== "Purchasing").every((link) => !link.short)).toBe(true);
});
