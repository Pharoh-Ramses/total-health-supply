import type { Customer } from "@/payload-types";

import { linkCustomerToClerkUser } from "@/lib/commerce/link-customer";
import { getPayloadClient } from "@/lib/payload/client";

export type EnsureCustomerInput = {
  clerkUserId: string;
  email: string | null;
  firstName?: string | null;
  lastName?: string | null;
  postalCode?: string | null;
};

/**
 * Resolve a Payload customer for the signed-in Clerk user.
 * Links an existing Woo/imported customer by email when possible; otherwise
 * creates a Square-native customer so /account can show new orders.
 */
export async function ensureCustomerForCheckout(
  input: EnsureCustomerInput,
): Promise<Customer | null> {
  const email = input.email?.trim().toLowerCase() || null;
  const linked = await linkCustomerToClerkUser({
    clerkUserId: input.clerkUserId,
    email,
  });

  if (linked) {
    return linked;
  }

  if (!email) {
    return null;
  }

  const payload = await getPayloadClient();
  const firstName = input.firstName?.trim() || undefined;
  const lastName = input.lastName?.trim() || undefined;
  const displayName =
    [firstName, lastName].filter(Boolean).join(" ") || email;

  const created = await payload.create({
    collection: "customers",
    overrideAccess: true,
    data: {
      clerkUserId: input.clerkUserId,
      email,
      firstName,
      lastName,
      displayName,
      username: email,
      role: "customer",
      dateCreated: new Date().toISOString(),
      isPayingCustomer: true,
      ordersCount: 0,
      totalSpent: 0,
      billing: {
        firstName,
        lastName,
        email,
        postcode: input.postalCode?.trim() || undefined,
        country: "US",
      },
    },
  });

  return created as Customer;
}
