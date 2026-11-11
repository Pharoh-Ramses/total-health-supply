import { expect, test, vi } from "vitest";

import {
  inviteUser,
  shopOrigin,
  type InviteClerk,
  type InviteDeps,
} from "@/lib/client-invite";

const clientId = "client_1" as never;
const env = { SHOP_URL: "https://shop.example/" };

function clerkWith({
  users = [],
  create = async () => ({}),
}: {
  users?: unknown[];
  create?: InviteClerk["invitations"]["createInvitation"];
} = {}) {
  const clerk = {
    users: { getUserList: vi.fn(async () => ({ data: users })) },
    invitations: { createInvitation: vi.fn(create) },
  };
  return clerk;
}

function deps(overrides: Partial<InviteDeps> = {}): InviteDeps {
  const clerk = clerkWith();
  return {
    env,
    invite: vi.fn(async ({ email }) => ({
      ok: true as const,
      result: { email: email.trim().toLowerCase() },
    })),
    clerk: async () => clerk,
    ...overrides,
  };
}

test("the shop origin must be an http or https URL, and loses any trailing slash or path", () => {
  expect(shopOrigin({})).toBeNull();
  expect(shopOrigin({ SHOP_URL: " " })).toBeNull();
  expect(shopOrigin({ SHOP_URL: "shop.example" })).toBeNull();
  expect(shopOrigin({ SHOP_URL: "ftp://shop.example" })).toBeNull();
  expect(shopOrigin({ SHOP_URL: "https://shop.example/" })).toBe(
    "https://shop.example",
  );
  expect(shopOrigin({ SHOP_URL: " http://localhost:3000/shop " })).toBe(
    "http://localhost:3000",
  );
});

test("an unconfigured shop refuses before linking anyone", async () => {
  const invite = vi.fn();
  const result = await inviteUser(
    clientId,
    "ada@acme.example",
    deps({ env: { SHOP_URL: "nope" }, invite }),
  );
  expect(result).toMatchObject({ ok: false, code: "not_configured" });
  expect(invite).not.toHaveBeenCalled();
});

test("a refused link is passed back and never reaches Clerk", async () => {
  const clerk = vi.fn();
  const refusal = {
    ok: false as const,
    code: "linked_elsewhere",
    message: "ada@acme.example is linked to Bright.",
  };
  const result = await inviteUser(
    clientId,
    "ada@acme.example",
    deps({ invite: async () => refusal, clerk }),
  );
  expect(result).toEqual(refusal);
  expect(clerk).not.toHaveBeenCalled();
});

test("a person with a Clerk account is linked without an email", async () => {
  const clerk = clerkWith({ users: [{ id: "user_ada" }] });
  const result = await inviteUser(
    clientId,
    " Ada@Acme.Example ",
    deps({ clerk: async () => clerk }),
  );
  expect(result).toEqual({ ok: true, emailed: false });
  expect(clerk.users.getUserList).toHaveBeenCalledWith({
    emailAddress: ["ada@acme.example"],
    limit: 1,
  });
  expect(clerk.invitations.createInvitation).not.toHaveBeenCalled();
});

test("a new person is invited to sign up on the shop", async () => {
  const clerk = clerkWith();
  const result = await inviteUser(
    clientId,
    "ada@acme.example",
    deps({ clerk: async () => clerk }),
  );
  expect(result).toEqual({ ok: true, emailed: true });
  expect(clerk.invitations.createInvitation).toHaveBeenCalledWith({
    emailAddress: "ada@acme.example",
    redirectUrl: "https://shop.example/sign-up",
    notify: true,
  });
});

test("an invitation already pending counts as sent", async () => {
  const clerk = clerkWith({
    create: async () => {
      throw Object.assign(new Error("duplicate"), {
        errors: [{ code: "duplicate_record", message: "already pending" }],
      });
    },
  });
  const result = await inviteUser(
    clientId,
    "ada@acme.example",
    deps({ clerk: async () => clerk }),
  );
  expect(result).toEqual({ ok: true, emailed: true });
});

test("any other Clerk failure says the link is saved and asks for a retry", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const clerk = clerkWith({
    create: async () => {
      throw new Error("Clerk is down");
    },
  });
  const result = await inviteUser(
    clientId,
    "ada@acme.example",
    deps({ clerk: async () => clerk }),
  );
  expect(result).toMatchObject({ ok: false, code: "invite_failed" });
  expect(!result.ok && result.message).toContain("ada@acme.example is linked");
});
