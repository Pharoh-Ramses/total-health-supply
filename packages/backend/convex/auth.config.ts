import type { AuthConfig } from "convex/server";

const clerkJwtIssuerDomain =
  process.env.CLERK_JWT_ISSUER_DOMAIN ||
  process.env.CLERK_FRONTEND_API_URL ||
  "";

/**
 * Clerk JWT issuer for staff-authenticated Convex functions.
 * Set CLERK_JWT_ISSUER_DOMAIN on the Convex deployment to the Clerk
 * Frontend API URL (https://<instance>.clerk.accounts.dev).
 * The Clerk JWT template / Convex integration must use audience "convex".
 */
export default {
  providers: [
    {
      domain: clerkJwtIssuerDomain,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
