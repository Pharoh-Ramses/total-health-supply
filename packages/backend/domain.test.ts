import assert from "node:assert/strict";

import {
  advertisedRetailPrice,
  availableQuantity,
  canListDistributionClass,
  packingSlipName,
} from "./convex/lib/domain";

assert.equal(availableQuantity({ onHand: 10, reserved: 3 }), 7);

assert.equal(
  canListDistributionClass("provider_only", {
    listsOtc: true,
    listsProviderOnly: true,
    kind: "consumer_marketplace",
  }).ok,
  false,
);

assert.equal(
  canListDistributionClass("otc", {
    listsOtc: true,
    listsProviderOnly: false,
    kind: "consumer_marketplace",
  }).ok,
  true,
);

assert.equal(
  canListDistributionClass("provider_only", {
    listsOtc: true,
    listsProviderOnly: true,
    kind: "client_storefront",
  }).ok,
  true,
);

for (const kind of [
  "owned_storefront",
  "client_storefront",
  "consumer_marketplace",
  "undecided",
  undefined,
] as const) {
  for (const listsOtc of [true, false]) {
    for (const listsProviderOnly of [true, false]) {
      const verdict = canListDistributionClass("restricted", {
        listsOtc,
        listsProviderOnly,
        kind,
      });
      assert.equal(verdict.ok ? "listed" : verdict.code, "restricted");
    }
  }
}

assert.equal(
  advertisedRetailPrice(
    20,
    [
      {
        enabled: true,
        type: "percent_off",
        percentOff: 10,
        startsAt: 0,
      },
    ],
    "sku-1",
  ),
  18,
);

const slip = packingSlipName({
  clientName: "Northside Clinic",
  packingSlipName: "Northside Supply",
  hideSupplierIdentity: true,
});
assert.equal(slip.soldBy, "Northside Supply");
assert.equal(slip.fulfilledBy, "Northside Supply");

console.log("domain: all checks passed");
