"use client";

import { createContext, useContext, type ReactNode } from "react";

import { resolveStaffName, type StaffDirectory } from "@/lib/staff-names";

const Directory = createContext<StaffDirectory | null>(null);

/** Staff names for client components under a server layout that read them with listStaff. */
export function StaffDirectoryProvider({
  staff,
  children,
}: {
  staff: StaffDirectory;
  children: ReactNode;
}) {
  return <Directory.Provider value={staff}>{children}</Directory.Provider>;
}

/** Turns a staff user id into a display name. */
export function useStaffName(): (userId: string) => string {
  const staff = useContext(Directory);
  if (!staff) throw new Error("useStaffName needs a StaffDirectoryProvider.");
  return (userId) => resolveStaffName(staff, userId);
}

/** The signed-in staff user's id. */
export function useStaffUserId(): string {
  const staff = useContext(Directory);
  if (!staff) throw new Error("useStaffUserId needs a StaffDirectoryProvider.");
  return staff.you;
}
