import { beforeEach, expect, test, vi } from "vitest";
const deps = vi.hoisted(() => ({
  mutation: vi.fn(),
  users: vi.fn(),
  invite: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/commerce/account", () => ({
  accountClient: async () => ({ mutation: deps.mutation }),
}));
vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: async () => ({
    users: { getUserList: deps.users },
    invitations: { createInvitation: deps.invite },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: deps.revalidate }));
vi.mock("@/lib/seo/site", () => ({ getSiteUrl: () => "https://shop.example" }));
import {
  inviteAccountUser,
  removeAccountUser,
  saveAccountAddresses,
} from "../app/actions/account";
const initial = { kind: "idle" as const, message: "" };
function emailForm() {
  const form = new FormData();
  form.set("email", "colleague@example.com");
  return form;
}
beforeEach(() => {
  vi.resetAllMocks();
  deps.mutation.mockResolvedValue({
    email: "colleague@example.com",
    already: false,
  });
  deps.users.mockResolvedValue({ data: [] });
  deps.invite.mockResolvedValue({});
});
test("a backend refusal cannot send a Clerk invitation", async () => {
  deps.mutation.mockRejectedValue(new Error("Practice is not approved"));
  expect((await inviteAccountUser(initial, emailForm())).kind).toBe("error");
  expect(deps.users).not.toHaveBeenCalled();
  expect(deps.invite).not.toHaveBeenCalled();
});
test("invitation uses the linked address and configured shop origin", async () => {
  expect((await inviteAccountUser(initial, emailForm())).kind).toBe("success");
  expect(deps.invite).toHaveBeenCalledWith({
    emailAddress: "colleague@example.com",
    redirectUrl: "https://shop.example/sign-up",
    notify: true,
  });
});
test("existing Clerk users are linked without another invitation", async () => {
  deps.users.mockResolvedValue({ data: [{ id: "existing" }] });
  expect((await inviteAccountUser(initial, emailForm())).message).toMatch(
    /sign in/,
  );
  expect(deps.invite).not.toHaveBeenCalled();
});
test("a pending Clerk invitation is a successful idempotent retry", async () => {
  deps.invite.mockRejectedValue({ errors: [{ code: "duplicate_record" }] });
  expect((await inviteAccountUser(initial, emailForm())).kind).toBe("success");
});
test("Clerk failures explain that the authorized link remains and can be retried", async () => {
  deps.invite.mockRejectedValue(new Error("unavailable"));
  expect((await inviteAccountUser(initial, emailForm())).message).toMatch(
    /linked.*email did not send/,
  );
});
test("removal refusal stays visible and does not report success", async () => {
  deps.mutation.mockRejectedValue(
    new Error("You can only remove people you invited."),
  );
  expect((await removeAccountUser(initial, emailForm())).kind).toBe("error");
});
test("address save rejects incomplete fields and preserves separate billing and shipping", async () => {
  expect((await saveAccountAddresses(initial, new FormData())).kind).toBe(
    "error",
  );
  expect(deps.mutation).not.toHaveBeenCalled();
  const form = new FormData();
  for (const kind of ["billing", "shipping"])
    for (const [key, value] of Object.entries({
      firstName: "Ada",
      lastName: "Buyer",
      address1: `${kind} street`,
      city: "Austin",
      state: "TX",
      postcode: "78701",
      country: "US",
    }))
      form.set(`${kind}.${key}`, value);
  expect((await saveAccountAddresses(initial, form)).kind).toBe("success");
  expect(deps.mutation.mock.calls[0]?.[1]).toMatchObject({
    billing: { address1: "billing street" },
    shipping: { address1: "shipping street" },
  });
});

test("same as billing saves the billing address for shipping and ignores stale shipping fields", async () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    firstName: "Ada",
    lastName: "Buyer",
    address1: "1 Main",
    city: "Austin",
    state: "TX",
    postcode: "78701",
    country: "US",
  }))
    form.set(`billing.${key}`, value);
  form.set("shipping.address1", "stale dock");
  form.set("shippingSameAsBilling", "on");
  expect((await saveAccountAddresses(initial, form)).kind).toBe("success");
  const saved = deps.mutation.mock.calls[0]?.[1];
  expect(saved.shipping).toEqual(saved.billing);
  expect(saved.shipping.address1).toBe("1 Main");
});

test("a separate shipping address is still required to be complete", async () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    firstName: "Ada",
    lastName: "Buyer",
    address1: "1 Main",
    city: "Austin",
    state: "TX",
    postcode: "78701",
    country: "US",
  }))
    form.set(`billing.${key}`, value);
  form.set("shipping.address1", "9 Dock Rd");
  expect(await saveAccountAddresses(initial, form)).toEqual({
    kind: "error",
    message: "Complete the required fields for your shipping address.",
  });
  expect(deps.mutation).not.toHaveBeenCalled();
});
