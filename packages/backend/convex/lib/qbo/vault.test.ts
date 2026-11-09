import { expect, test } from "vitest";

import { IntuitApp } from "./intuit";
import { vaultFor } from "./vault";

const pair = { accessToken: "mock-access-token", refreshToken: "mock-refresh-token" };
const binding = { orgId: "org", realmId: "123", environment: "sandbox" as const };

test("the seal round-trips and hides the tokens", async () => {
  const vault = vaultFor(IntuitApp.from("test-client", "test-secret"));
  const sealed = await vault.seal(pair, binding);
  expect(sealed.includes("mock-access-token")).toBe(false);
  expect(sealed.includes("mock-refresh-token")).toBe(false);
  expect(await vault.open(sealed, binding)).toEqual(pair);
  expect(await vault.open(sealed, { ...binding, orgId: "other" })).toBeNull();
  expect(await vault.open(sealed, { ...binding, realmId: "456" })).toBeNull();
  expect(await vault.open(sealed, { ...binding, environment: "production" })).toBeNull();
  const other = vaultFor(IntuitApp.from("test-client", "other-secret"));
  expect(await other.open(sealed, binding)).toBeNull();
});

test("IntuitApp JSON hides the client secret", () => {
  const app = IntuitApp.from("test-client", "test-secret");
  expect(JSON.stringify(app)).toBe(JSON.stringify({ clientId: "test-client" }));
  expect(JSON.stringify(app).includes("test-secret")).toBe(false);
});
