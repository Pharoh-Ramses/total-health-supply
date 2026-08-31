export type StaffUserLike = {
  id: string;
  primaryEmailAddress?: { emailAddress: string } | null;
  emailAddresses?: Array<{ emailAddress: string }>;
  publicMetadata?: Record<string, unknown>;
};

export type StaffClaimsLike = {
  role?: unknown;
  publicMetadata?: { role?: unknown };
  public_metadata?: { role?: unknown };
};

export type StaffAllowlist = {
  emails: string[];
  userIds: string[];
};

function parseCsvAllowlist(value: string | undefined): string[] {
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

export function isStaffAccessConfigured(
  allowlist: StaffAllowlist = readStaffAllowlistsFromEnv(),
): boolean {
  return allowlist.emails.length > 0 || allowlist.userIds.length > 0;
}

function primaryEmailForUser(user: StaffUserLike): string | undefined {
  const email = user.primaryEmailAddress?.emailAddress.trim().toLowerCase();
  return email || undefined;
}

function roleFromUnknown(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) {
    return value.trim().toLowerCase();
  }
  return undefined;
}

export function staffRoleFromClaims(
  claims: StaffClaimsLike | object | null | undefined,
): string | undefined {
  if (!claims || typeof claims !== "object") return undefined;
  const record = claims as StaffClaimsLike;
  return (
    roleFromUnknown(record.role) ??
    roleFromUnknown(record.publicMetadata?.role) ??
    roleFromUnknown(record.public_metadata?.role)
  );
}

export function isStaffUser(
  user: StaffUserLike | null | undefined,
  allowlist: StaffAllowlist = readStaffAllowlistsFromEnv(),
  sessionClaims?: StaffClaimsLike | object | null,
): boolean {
  if (!user) return false;
  const role = staffRoleFromClaims(sessionClaims);
  if (role === "staff" || role === "admin") {
    return true;
  }
  if (allowlist.userIds.includes(user.id)) {
    return true;
  }
  const email = primaryEmailForUser(user);
  return Boolean(email && allowlist.emails.includes(email));
}
