import type { Auth, RegisteredAction, RegisteredMutation, RegisteredQuery } from "convex/server";
import { ConvexError, type Infer, type ObjectType, type PropertyValidators, type Validator } from "convex/values";

import { action, mutation, query, type ActionCtx, type MutationCtx, type QueryCtx } from "../_generated/server";

/** Who may call a public Convex function. `packages/backend/access.ts` names the class of every one. */
export type Access = "public" | "shopper" | "staff";

/** The signed-in shopper, read from the Clerk token and never from an argument. `verifiedEmail` is null unless Clerk verified it. */
export type Shopper = { readonly clerkUserId: string; readonly verifiedEmail: string | null };

export type AccessDenied = { code: "unauthenticated" } | { code: "forbidden" };

async function requireStaff(auth: Auth): Promise<void> {
  const identity = await auth.getUserIdentity();
  if (!identity) throw new ConvexError<AccessDenied>({ code: "unauthenticated" });
  const adminSlug = process.env.WMS_ADMIN_ORG_SLUG?.trim();
  if (!adminSlug || identity.org_slug !== adminSlug) throw new ConvexError<AccessDenied>({ code: "forbidden" });
}

async function requireShopper(auth: Auth): Promise<Shopper> {
  const identity = await auth.getUserIdentity();
  if (!identity) throw new ConvexError<AccessDenied>({ code: "unauthenticated" });
  const email = identity.emailVerified === true ? identity.email?.trim().toLowerCase() : undefined;
  return { clerkUserId: identity.subject, verifiedEmail: email || null };
}

function declare<F extends object>(access: Access, registered: F): F {
  return Object.assign(registered, { access });
}

type Definition<Ctx> = { args?: unknown; returns?: unknown; handler: (ctx: Ctx, args: never) => unknown };

/** Anonymous storefront reads. */
export const publicQuery = ((definition: Definition<QueryCtx>) => declare("public", query(definition as never))) as typeof query;

/** Reads for a signed-in member of the WMS admin organization. */
export const staffQuery = ((definition: Definition<QueryCtx>) =>
  declare(
    "staff",
    query({
      ...definition,
      handler: async (ctx: QueryCtx, args: never) => {
        await requireStaff(ctx.auth);
        return await definition.handler(ctx, args);
      },
    } as never),
  )) as typeof query;

/** Writes for a signed-in member of the WMS admin organization. */
export const staffMutation = ((definition: Definition<MutationCtx>) =>
  declare(
    "staff",
    mutation({
      ...definition,
      handler: async (ctx: MutationCtx, args: never) => {
        await requireStaff(ctx.auth);
        return await definition.handler(ctx, args);
      },
    } as never),
  )) as typeof mutation;

/** Provider calls for a signed-in member of the WMS admin organization. */
export const staffAction = ((definition: Definition<ActionCtx>) =>
  declare(
    "staff",
    action({
      ...definition,
      handler: async (ctx: ActionCtx, args: never) => {
        await requireStaff(ctx.auth);
        return await definition.handler(ctx, args);
      },
    } as never),
  )) as typeof action;

type ShopperDefinition<Ctx, Args extends PropertyValidators, Returns extends Validator<unknown, "required", string>> = {
  args: Args;
  returns: Returns;
  handler: (ctx: Ctx & { shopper: Shopper }, args: ObjectType<Args>) => Promise<Infer<Returns>>;
};

/** Reads of the calling shopper's own records. */
export function shopperQuery<Args extends PropertyValidators, Returns extends Validator<unknown, "required", string>>(
  definition: ShopperDefinition<QueryCtx, Args, Returns>,
): RegisteredQuery<"public", ObjectType<Args>, Promise<Infer<Returns>>> {
  return declare(
    "shopper",
    query({
      args: definition.args,
      returns: definition.returns,
      handler: async (ctx: QueryCtx, args: ObjectType<Args>) =>
        await definition.handler({ ...ctx, shopper: await requireShopper(ctx.auth) }, args),
    } as never),
  );
}

/** Writes to the calling shopper's own records. */
export function shopperMutation<Args extends PropertyValidators, Returns extends Validator<unknown, "required", string>>(
  definition: ShopperDefinition<MutationCtx, Args, Returns>,
): RegisteredMutation<"public", ObjectType<Args>, Promise<Infer<Returns>>> {
  return declare(
    "shopper",
    mutation({
      args: definition.args,
      returns: definition.returns,
      handler: async (ctx: MutationCtx, args: ObjectType<Args>) =>
        await definition.handler({ ...ctx, shopper: await requireShopper(ctx.auth) }, args),
    } as never),
  );
}

/** Provider reads for the authenticated shopper, followed by atomic internal writes. */
export function shopperAction<Args extends PropertyValidators, Returns extends Validator<unknown, "required", string>>(
  definition: ShopperDefinition<ActionCtx, Args, Returns>,
): RegisteredAction<"public", ObjectType<Args>, Promise<Infer<Returns>>> {
  return declare("shopper", action({
    args: definition.args, returns: definition.returns,
    handler: async (ctx: ActionCtx, args: ObjectType<Args>) => await definition.handler({ ...ctx, shopper: await requireShopper(ctx.auth) }, args),
  } as never));
}
