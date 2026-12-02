"use server";
import { clerkClient } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { getSiteUrl } from "@/lib/seo/site";
import { api } from "@ths/backend/api";
import { accountClient } from "@/lib/commerce/account";
export type AccountActionState = {
  kind: "idle" | "success" | "error";
  message: string;
};
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}
export async function inviteAccountUser(
  _: AccountActionState,
  form: FormData,
): Promise<AccountActionState> {
  let linked = false;
  try {
    const email = String(form.get("email") ?? "");
    const client = await accountClient();
    const result = await client.mutation(api.account.inviteUser, { email });
    linked = true;
    revalidatePath("/account", "layout");
    const clerk = await clerkClient();
    const existing = await clerk.users.getUserList({
      emailAddress: [result.email],
      limit: 1,
    });
    if (!existing.data.length) {
      const origin = getSiteUrl();
      try {
        await clerk.invitations.createInvitation({
          emailAddress: result.email,
          redirectUrl: `${origin}/sign-up`,
          notify: true,
        });
      } catch (error) {
        const duplicate =
          typeof error === "object" &&
          error !== null &&
          "errors" in error &&
          Array.isArray(error.errors) &&
          error.errors.some(
            (e: unknown) =>
              typeof e === "object" &&
              e !== null &&
              "code" in e &&
              e.code === "duplicate_record",
          );
        if (!duplicate) throw error;
      }
    }
    return {
      kind: "success",
      message: existing.data.length
        ? "Your colleague is linked. They can sign in with this email to access the practice."
        : "Invitation sent. Your colleague can now join your practice.",
    };
  } catch (error) {
    return {
      kind: "error",
      message: linked
        ? "The person is linked, but the email did not send. Invite again to retry."
        : message(error),
    };
  }
}
export async function removeAccountUser(
  _: AccountActionState,
  form: FormData,
): Promise<AccountActionState> {
  try {
    const client = await accountClient();
    await client.mutation(api.account.removeUser, {
      email: String(form.get("email") ?? ""),
    });
    revalidatePath("/account", "layout");
    return { kind: "success", message: "Team member removed." };
  } catch (error) {
    return { kind: "error", message: message(error) };
  }
}
export async function saveAccountAddresses(
  _: AccountActionState,
  form: FormData,
): Promise<AccountActionState> {
  const address = (prefix: string) => {
    const field = (key: string) =>
      String(form.get(`${prefix}.${key}`) ?? "").trim();
    return {
      firstName: field("firstName"),
      lastName: field("lastName"),
      company: field("company"),
      address1: field("address1"),
      address2: field("address2"),
      city: field("city"),
      state: field("state"),
      postcode: field("postcode"),
      country: field("country"),
      phone: field("phone"),
      email: field("email"),
    };
  };
  try {
    const billing = address("billing");
    // The form disables the shipping fields while they mirror billing.
    const sameAsBilling = form.get("shippingSameAsBilling") === "on";
    const shipping = sameAsBilling ? billing : address("shipping");
    const entries = [
      ["billing", billing],
      ["shipping", shipping],
    ] as const;
    for (const [kind, value] of entries)
      if (
        ![
          value.firstName,
          value.lastName,
          value.address1,
          value.city,
          value.state,
          value.postcode,
          value.country,
        ].every(Boolean)
      )
        return {
          kind: "error",
          message: `Complete the required fields for your ${kind} address.`,
        };
    const client = await accountClient();
    await client.mutation(api.commerce.saveAddresses, { billing, shipping });
    revalidatePath("/account/addresses");
    return {
      kind: "success",
      message: "Addresses saved. Future checkouts will use these details.",
    };
  } catch (error) {
    return { kind: "error", message: message(error) };
  }
}
