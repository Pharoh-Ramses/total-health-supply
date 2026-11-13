import { expect, test } from "vitest";
import {
  accountBand,
  accountShellGrid,
  isAccountWorkspace,
  shopFrame,
} from "../lib/shop-frame";

test("catalog pages stay on the 1920px shop frame", () => {
  expect(shopFrame).toBe(
    "mx-auto w-full max-w-[1920px] px-4 sm:px-6 xl:px-8",
  );
});

test("account routes use a full-width band with the same inset", () => {
  expect(accountBand).toBe("w-full px-4 sm:px-6 xl:px-8");
});

test("the account shell tracks the inset and stays uncapped", () => {
  expect(accountShellGrid).toContain("272px");
  expect(accountShellGrid).toContain("288px");
  expect(accountShellGrid).toContain("minmax(0,1fr)");
  expect(accountShellGrid).not.toContain("max-w");

  const tracks = [...accountShellGrid.matchAll(/(\d+)px/g)].map((match) =>
    Number(match[1]),
  );
  expect(Math.abs(tracks[0] - tracks[1])).toBe(16);
});

test("the full-width frame is only the practice account workspace", () => {
  expect(isAccountWorkspace("/account")).toBe(true);
  expect(isAccountWorkspace("/account/orders/x/invoice")).toBe(true);
  expect(isAccountWorkspace(null)).toBe(false);
  expect(isAccountWorkspace("/accountancy")).toBe(false);
  expect(isAccountWorkspace("/products")).toBe(false);
});
