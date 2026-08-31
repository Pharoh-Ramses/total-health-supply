import type { UserIdentity } from "convex/server";

import type { MutationCtx, QueryCtx } from "../_generated/server";

export type StaffAllowlist = {
  emails: string[];
  userIds: string[];
};

export type StaffIdentityLike = {
  subject: string;
  email?: string;
  role?: unknown;
  publicMetadata?: { role?: unknown };
};

export function parseCsvAllowlist(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function readStaffAllowlistsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): StaffAllowlist {
  return {
    emails: parseCsvAllowlist(env.STAFF_EMAILS).map((email) =>
      email.toLowerCase(),
    ),
    userIds: parseCsvAllowlist(env.STAFF_CLERK_USER_IDS),
  };
}

export function staffRoleFromIdentity(
  identity: StaffIdentityLike,
): string | undefined {
  if (typeof identity.role === "string" && identity.role.trim()) {
    return identity.role.trim().toLowerCase();
  }
  const metadataRole = identity.publicMetadata?.role;
  if (typeof metadataRole === "string" && metadataRole.trim()) {
    return metadataRole.trim().toLowerCase();
  }
  return undefined;
}

export function hasStaffRole(identity: StaffIdentityLike): boolean {
  const role = staffRoleFromIdentity(identity);
  return role === "staff" || role === "admin";
}

export function isStaffIdentity(
  identity: StaffIdentityLike,
  allowlist: StaffAllowlist = readStaffAllowlistsFromEnv(),
): boolean {
  if (hasStaffRole(identity)) {
    return true;
  }
  const email = identity.email?.trim().toLowerCase();
  if (email && allowlist.emails.includes(email)) {
    return true;
  }
  if (identity.subject && allowlist.userIds.includes(identity.subject)) {
    return true;
  }
  return false;
}

export function staffAccessError(
  identity: StaffIdentityLike | null,
  allowlist: StaffAllowlist = readStaffAllowlistsFromEnv(),
): Error {
  if (!identity) {
    return new Error("Not authenticated");
  }
  if (
    allowlist.emails.length === 0 &&
    allowlist.userIds.length === 0 &&
    !hasStaffRole(identity)
  ) {
    return new Error("Staff access is not configured");
  }
  return new Error("Staff access required");
}

export async function requireStaff(
  ctx: QueryCtx | MutationCtx,
): Promise<UserIdentity> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || !isStaffIdentity(identity)) {
    throw staffAccessError(identity);
  }
  return identity;
}
