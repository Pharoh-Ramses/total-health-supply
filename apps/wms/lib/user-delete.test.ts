import { expect, test, vi } from "vitest";

import { deleteUser, type DeleteDeps } from "@/lib/user-delete";

const customerId = "customer_1" as never;

function clerkWith({
  staff = false,
  check = undefined as (() => Promise<never>) | undefined,
  remove = async () => ({}),
} = {}) {
  return {
    organizations: {
      getOrganizationMembershipList: vi.fn(
        check ?? (async () => ({ data: staff ? [{ id: "orgmem_1" }] : [] })),
      ),
    },
    users: { deleteUser: vi.fn(remove) },
  };
}

function setup(
  clerk: ReturnType<typeof clerkWith>,
  overrides: Partial<DeleteDeps> = {},
) {
  const remove = vi.fn(
    async ({ clerkUserId }: { clerkUserId: string | null }) => ({
      ok: true as const,
      result: { clerkUserId },
    }),
  );
  const deps: DeleteDeps = {
    adminOrgId: "org_admin",
    remove,
    clerk: async () => clerk,
    ...overrides,
  };
  return { deps, remove };
}

function clerkError(status: number) {
  return Object.assign(new Error(`status ${status}`), { status });
}

test("a person with orders is refused by Convex and their sign-in is never deleted", async () => {
  const clerk = clerkWith();
  const refusal = {
    ok: false as const,
    code: "has_orders",
    message: "Ada has orders, so they stay on record.",
  };
  const result = await deleteUser(
    customerId,
    "user_ada",
    setup(clerk, { remove: async () => refusal }).deps,
  );
  expect(result).toEqual(refusal);
  expect(clerk.users.deleteUser).not.toHaveBeenCalled();
});

test("a member of the WMS admin organization is refused before anything is deleted", async () => {
  const clerk = clerkWith({ staff: true });
  const run = setup(clerk);
  const result = await deleteUser(customerId, "user_staff", run.deps);
  expect(result).toMatchObject({ ok: false, code: "staff_account" });
  expect(clerk.organizations.getOrganizationMembershipList).toHaveBeenCalledWith(
    { organizationId: "org_admin", userId: ["user_staff"], limit: 1 },
  );
  expect(run.remove).not.toHaveBeenCalled();
  expect(clerk.users.deleteUser).not.toHaveBeenCalled();
});

test("a failed staff check deletes nothing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const clerk = clerkWith({
    check: async () => {
      throw clerkError(500);
    },
  });
  const run = setup(clerk);
  expect(await deleteUser(customerId, "user_ada", run.deps)).toMatchObject({
    ok: false,
    code: "clerk_unreachable",
  });
  expect(run.remove).not.toHaveBeenCalled();
});

test("a person who never signed in is deleted without touching Clerk", async () => {
  const clerk = vi.fn();
  const run = setup(clerkWith(), { clerk });
  expect(await deleteUser(customerId, null, run.deps)).toEqual({
    ok: true,
    warning: null,
  });
  expect(run.remove).toHaveBeenCalledWith({ customerId, clerkUserId: null });
  expect(clerk).not.toHaveBeenCalled();
});

test("a signed-in person is deleted, then their sign-in", async () => {
  const clerk = clerkWith();
  const run = setup(clerk);
  expect(await deleteUser(customerId, "user_ada", run.deps)).toEqual({
    ok: true,
    warning: null,
  });
  expect(run.remove).toHaveBeenCalledWith({
    customerId,
    clerkUserId: "user_ada",
  });
  expect(clerk.users.deleteUser).toHaveBeenCalledWith("user_ada");
  expect(run.remove.mock.invocationCallOrder[0]).toBeLessThan(
    clerk.users.deleteUser.mock.invocationCallOrder[0],
  );
});

test("a sign-in Clerk no longer has counts as removed", async () => {
  const clerk = clerkWith({
    remove: async () => {
      throw clerkError(404);
    },
  });
  expect(await deleteUser(customerId, "user_ada", setup(clerk).deps)).toEqual({
    ok: true,
    warning: null,
  });
});

test("a Clerk failure after the delete reports the person deleted and the sign-in kept", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const clerk = clerkWith({
    remove: async () => {
      throw clerkError(500);
    },
  });
  const result = await deleteUser(customerId, "user_ada", setup(clerk).deps);
  expect(result).toMatchObject({ ok: true });
  expect(result.ok && result.warning).toContain("sign-in could not be removed");
});
