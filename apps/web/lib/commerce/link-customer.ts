import type { Customer } from "@/payload-types";

import { getPayloadClient } from "@/lib/payload/client";
import {
  getCustomerByClerkUserId,
  getCustomerByEmail,
} from "@/lib/payload/commerce-queries";

export async function linkCustomerToClerkUser(input: {
  clerkUserId: string;
  email: string | null;
}): Promise<Customer | null> {
  const { clerkUserId } = input;
  const email = input.email?.trim().toLowerCase() ?? null;

  const byClerk = await getCustomerByClerkUserId(clerkUserId);
  if (byClerk) {
    if (email && byClerk.email !== email) {
      const payload = await getPayloadClient();
      const updated = await payload.update({
        collection: "customers",
        id: byClerk.id,
        data: { email },
        overrideAccess: true,
      });
      return updated as Customer;
    }

    return byClerk;
  }

  if (!email) {
    return null;
  }

  const customer = await getCustomerByEmail(email);
  if (!customer) {
    return null;
  }

  if (customer.clerkUserId && customer.clerkUserId !== clerkUserId) {
    return null;
  }

  if (customer.clerkUserId === clerkUserId) {
    return customer;
  }

  const payload = await getPayloadClient();
  const updated = await payload.update({
    collection: "customers",
    id: customer.id,
    data: { clerkUserId },
    overrideAccess: true,
  });

  return updated as Customer;
}
