export type StaffUserLike = {
  id: string;
  primaryEmailAddress?: { emailAddress: string } | null;
  emailAddresses?: Array<{ emailAddress: string }>;
  publicMetadata?: Record<string, unknown>;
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

function emailsForUser(user: StaffUserLike): string[] {
  const emails = new Set<string>();
  const primary = user.primaryEmailAddress?.emailAddress.trim().toLowerCase();
  if (primary) emails.add(primary);
  for (const address of user.emailAddresses ?? []) {
    const email = address.emailAddress.trim().toLowerCase();
    if (email) emails.add(email);
  }
  return [...emails];
}

function staffRoleFromUser(user: StaffUserLike): string | undefined {
  const role = user.publicMetadata?.role;
  if (typeof role === "string" && role.trim()) {
    return role.trim().toLowerCase();
  }
  return undefined;
}

export function isStaffUser(
  user: StaffUserLike | null | undefined,
  allowlist: StaffAllowlist = readStaffAllowlistsFromEnv(),
): boolean {
  if (!user) return false;
  const role = staffRoleFromUser(user);
  if (role === "staff" || role === "admin") {
    return true;
  }
  if (allowlist.userIds.includes(user.id)) {
    return true;
  }
  return emailsForUser(user).some((email) => allowlist.emails.includes(email));
}
