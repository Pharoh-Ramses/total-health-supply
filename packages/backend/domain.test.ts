import assert from "node:assert/strict";

import {
  advertisedRetailPrice,
  applyMovement,
  availableQuantity,
  canListDistributionClass,
  packingSlipName,
} from "./convex/lib/domain";

assert.equal(availableQuantity({ onHand: 10, reserved: 3 }), 7);

const reserved = applyMovement({ onHand: 10, reserved: 0 }, "reserve", 4);
assert.equal(reserved.error, undefined);
assert.equal(reserved.level.reserved, 4);
assert.equal(availableQuantity(reserved.level), 6);

const oversell = applyMovement({ onHand: 2, reserved: 0 }, "reserve", 3);
assert.equal(oversell.error, "Insufficient available quantity.");

const shipped = applyMovement({ onHand: 10, reserved: 4 }, "ship", 4);
assert.equal(shipped.level.onHand, 6);
assert.equal(shipped.level.reserved, 0);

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
