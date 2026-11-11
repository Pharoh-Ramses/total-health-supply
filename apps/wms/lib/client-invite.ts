import "server-only";

import type { Id } from "@ths/backend/dataModel";

import type { WmsCommandArgs, WmsCommandResult } from "@/lib/wms-command";

type Env = Record<string, string | undefined>;

export type InviteResult =
  | { ok: true; emailed: boolean }
  | { ok: false; code: string; message: string };

export type InviteClerk = {
  users: {
    getUserList(params: {
      emailAddress: string[];
      limit: number;
    }): Promise<{ data: unknown[] }>;
  };
  invitations: {
    createInvitation(params: {
      emailAddress: string;
      redirectUrl: string;
      notify: boolean;
    }): Promise<unknown>;
  };
};

export type InviteDeps = {
  env: Env;
  invite: (
    args: WmsCommandArgs<"client.inviteUser">,
  ) => Promise<WmsCommandResult<"client.inviteUser">>;
  clerk: () => Promise<InviteClerk>;
};

export function shopOrigin(env: Env): string | null {
  const raw = env.SHOP_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function pendingInvitation(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("errors" in error))
    return false;
  const { errors } = error as { errors: unknown };
  return (
    Array.isArray(errors) &&
    errors.some(
      (entry: unknown) =>
        typeof entry === "object" &&
        entry !== null &&
        "code" in entry &&
        entry.code === "duplicate_record",
    )
  );
}

/**
 * Links the email first so a refused link never sends a stray email. A person
 * who already has a Clerk account gets no email, because the shop resolves the
 * link from their verified email on their next visit.
 */
export async function inviteUser(
  clientId: Id<"clients">,
  email: string,
  { env, invite, clerk }: InviteDeps,
): Promise<InviteResult> {
  const shop = shopOrigin(env);
  if (!shop) {
    return {
      ok: false,
      code: "not_configured",
      message: "Set SHOP_URL to the shop's origin on the WMS server.",
    };
  }
  const linked = await invite({ clientId, email });
  if (!linked.ok) return linked;
  const address = linked.result.email;
  try {
    const client = await clerk();
    const existing = await client.users.getUserList({
      emailAddress: [address],
      limit: 1,
    });
    if (existing.data.length > 0) return { ok: true, emailed: false };
    try {
      await client.invitations.createInvitation({
        emailAddress: address,
        redirectUrl: `${shop}/sign-up`,
        notify: true,
      });
    } catch (error) {
      if (!pendingInvitation(error)) throw error;
    }
    return { ok: true, emailed: true };
  } catch (error) {
    console.error("Clerk invitation failed", error);
    return {
      ok: false,
      code: "invite_failed",
      message: `${address} is linked, but the invite email did not send. Invite again to retry; the link stays as it is.`,
    };
  }
}
