import { ensureStorefrontCustomer } from "@/lib/commerce/queries";

export async function linkCustomerToClerkUser(input: {
  clerkUserId: string;
  email: string | null;
}) {
  if (!input.email) return null;
  return await ensureStorefrontCustomer({
    clerkUserId: input.clerkUserId,
    email: input.email,
  });
}
