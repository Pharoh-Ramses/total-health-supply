export const FORMER_STAFF_LABEL = "Former staff";

export type StaffMemberEntry =
  | { kind: "member"; userId: string; name: string }
  | { kind: "invited" };

export type StaffDirectory = {
  names: Record<string, string>;
  you: string;
};

export function buildStaffDirectory(
  rows: readonly StaffMemberEntry[],
  you: string,
): StaffDirectory {
  const names: Record<string, string> = {};
  for (const row of rows) {
    if (row.kind !== "member") continue;
    const trimmed = row.name.trim();
    if (trimmed) names[row.userId] = trimmed;
  }
  return { names, you };
}

export function resolveStaffName(
  staff: StaffDirectory,
  userId: string,
  options?: { selfLabel?: string },
): string {
  if (options?.selfLabel !== undefined && userId === staff.you) {
    return options.selfLabel;
  }
  if (Object.hasOwn(staff.names, userId)) {
    const trimmed = staff.names[userId]?.trim();
    if (trimmed) return trimmed;
  }
  if (userId === staff.you) return "You";
  return FORMER_STAFF_LABEL;
}
