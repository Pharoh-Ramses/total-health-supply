import { ConvexError, v, type Infer } from "convex/values";

export const actorV = v.object({ userId: v.string(), orgId: v.string() });
export type Actor = Infer<typeof actorV>;

export type Refusal = { code: string; message: string };

export function refuse(code: string, message: string): never {
  throw new ConvexError({ code, message });
}

export function requireNote(note: string | undefined, what: string): string {
  const trimmed = note?.trim() ?? "";
  if (trimmed === "") refuse("note_required", `${what} needs a note saying why.`);
  return trimmed.slice(0, 500);
}
