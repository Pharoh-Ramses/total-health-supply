import assert from "node:assert/strict";

import { isStaffAccessConfigured, isStaffUser } from "../lib/auth/staff";

const owner = {
  id: "user_owner",
  primaryEmailAddress: { emailAddress: "ramses@example.com" },
  emailAddresses: [{ emailAddress: "ramses@example.com" }],
  publicMetadata: {},
};

const customer = {
  id: "user_shopper",
  primaryEmailAddress: { emailAddress: "shopper@example.com" },
  emailAddresses: [{ emailAddress: "shopper@example.com" }],
  publicMetadata: {},
};

assert.equal(
  isStaffUser(owner, { emails: ["ramses@example.com"], userIds: [] }),
  true,
);
assert.equal(
  isStaffUser(
    { ...owner, primaryEmailAddress: { emailAddress: "RAMSES@example.com" } },
    { emails: ["ramses@example.com"], userIds: [] },
  ),
  true,
);
assert.equal(
  isStaffUser(owner, { emails: [], userIds: ["user_owner"] }),
  true,
);
assert.equal(
  isStaffUser(customer, { emails: [], userIds: [] }, { role: "staff" }),
  true,
);
assert.equal(
  isStaffUser(
    customer,
    { emails: [], userIds: [] },
    { public_metadata: { role: "admin" } },
  ),
  true,
);
assert.equal(
  isStaffUser(
    { ...customer, publicMetadata: { role: "staff" } },
    { emails: [], userIds: [] },
  ),
  false,
);
assert.equal(
  isStaffUser(
    {
      ...customer,
      emailAddresses: [
        { emailAddress: "shopper@example.com" },
        { emailAddress: "ramses@example.com" },
      ],
    },
    { emails: ["ramses@example.com"], userIds: [] },
  ),
  false,
);
assert.equal(
  isStaffUser(customer, { emails: ["ramses@example.com"], userIds: [] }),
  false,
);
assert.equal(isStaffUser(null, { emails: ["ramses@example.com"], userIds: [] }), false);
assert.equal(isStaffAccessConfigured({ emails: [], userIds: [] }), false);
assert.equal(isStaffAccessConfigured({ emails: ["a@b.com"], userIds: [] }), true);

console.log("verify-staff-allowlist: ok");
