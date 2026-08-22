import { getAuthUser, getAuthUserId } from "@/lib/auth";
import {
  ensureStorefrontCustomer,
  getCustomerByClerkUserId,
  mapPortalCustomer,
} from "@/lib/commerce/queries";
import type { PortalCustomer } from "@/lib/commerce/types";

export type CustomerSession =
  | {
      matched: true;
      email: string;
      clerkUserId: string;
      customer: PortalCustomer;
    }
  | {
      matched: false;
      email: string | null;
      clerkUserId: string | null;
    };

export async function getCustomerSession(): Promise<CustomerSession> {
  const [user, clerkUserId] = await Promise.all([
    getAuthUser(),
    getAuthUserId(),
  ]);
  const email =
    user?.primaryEmailAddress?.emailAddress?.trim().toLowerCase() ?? null;
  const firstName = user?.firstName?.trim() || null;
  const lastName = user?.lastName?.trim() || null;

  if (!clerkUserId) {
    return { matched: false, email, clerkUserId: null };
  }

  let customer = await getCustomerByClerkUserId(clerkUserId);

  if (!customer && email) {
    customer = await ensureStorefrontCustomer({
      clerkUserId,
      email,
      firstName,
      lastName,
    });
  }

  if (!customer) {
    return { matched: false, email, clerkUserId };
  }

  return {
    matched: true,
    email: customer.email ?? email ?? "",
    clerkUserId,
    customer: mapPortalCustomer(customer),
  };
}
