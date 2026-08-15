import type { Customer } from "@/payload-types";

import type { CheckoutAddress } from "@/lib/checkout/address";
import { toPayloadAddress } from "@/lib/checkout/address";
import { linkCustomerToClerkUser } from "@/lib/commerce/link-customer";
import { getPayloadClient } from "@/lib/payload/client";

export type EnsureCustomerInput = {
  clerkUserId: string;
  email: string | null;
  firstName?: string | null;
  lastName?: string | null;
  postalCode?: string | null;
  /** Defaults to true for checkout; account visits create a non-paying stub. */
  isPayingCustomer?: boolean;
};

/**
 * Resolve a Payload customer for the signed-in Clerk user.
 * Links an existing Woo/imported customer by email when possible; otherwise
 * creates a Square-native customer so /account can show orders in one history.
 */
export async function ensureCustomerForUser(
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
  const isPayingCustomer = input.isPayingCustomer ?? false;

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
      isPayingCustomer,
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

/**
 * Resolve or create a paying customer during Square checkout.
 */
export async function ensureCustomerForCheckout(
  input: EnsureCustomerInput,
): Promise<Customer | null> {
  return ensureCustomerForUser({ ...input, isPayingCustomer: true });
}

/**
 * Persist the latest checkout billing and shipping onto the customer record.
 */
export async function saveCustomerCheckoutAddresses(input: {
  customer: Customer;
  email: string;
  billing: CheckoutAddress;
  shipping: CheckoutAddress;
}): Promise<void> {
  const payload = await getPayloadClient();
  const firstName =
    input.billing.firstName ||
    input.shipping.firstName ||
    input.customer.firstName ||
    undefined;
  const lastName =
    input.billing.lastName ||
    input.shipping.lastName ||
    input.customer.lastName ||
    undefined;
  const displayName =
    [firstName, lastName].filter(Boolean).join(" ") ||
    input.email ||
    input.customer.displayName ||
    undefined;

  await payload.update({
    collection: "customers",
    id: input.customer.id,
    overrideAccess: true,
    data: {
      email: input.email || input.customer.email || undefined,
      firstName,
      lastName,
      displayName,
      billing: toPayloadAddress(input.billing, input.email),
      shipping: toPayloadAddress(input.shipping, input.email),
    },
  });
}
