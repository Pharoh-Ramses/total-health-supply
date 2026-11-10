import type { UserIdentity } from "convex/server";

/** A signed-in member of the WMS admin organization, as `convex/lib/access.ts` reads the Clerk token. */
export const STAFF: Partial<UserIdentity> = { subject: "user_staff", org_id: "org_admin", org_slug: "admin" };

export type Registered = {
  isPublic?: boolean;
  isInternal?: boolean;
  isQuery?: boolean;
  isMutation?: boolean;
  isAction?: boolean;
  access?: string;
  exportArgs?: () => string;
};

/** Every query, mutation, and action the modules export, keyed `module:function`. */
export async function registered(modules: Record<string, () => Promise<unknown>>): Promise<Map<string, Registered>> {
  const found = new Map<string, Registered>();
  for (const [file, load] of Object.entries(modules)) {
    if (file.includes("_generated") || /\.test\.ts$/.test(file) || file.endsWith("schema.ts")) continue;
    const loaded = (await load()) as Record<string, unknown>;
    const name = file.replace(/^\.\//, "").replace(/\.ts$/, "");
    for (const [key, value] of Object.entries(loaded)) {
      if (typeof value !== "function" && (typeof value !== "object" || value === null)) continue;
      const fn = value as Registered;
      if (fn.isMutation || fn.isAction || fn.isQuery) found.set(`${name}:${key}`, fn);
    }
  }
  return found;
}
