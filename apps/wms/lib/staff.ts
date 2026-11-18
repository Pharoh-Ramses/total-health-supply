import "server-only";

import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { clerkClient } from "@clerk/nextjs/server";

import type { WmsActor } from "@/lib/require-wms-access";

export type StaffRow =
  | {
      kind: "member";
      userId: string;
      name: string;
      email: string;
      since: number;
      you: boolean;
    }
  | { kind: "invited"; invitationId: string; email: string; since: number };

export type StaffResult = { ok: true; text: string } | { ok: false; text: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function listStaff(actor: WmsActor): Promise<StaffRow[]> {
  const clerk = await clerkClient();
  const [members, invitations] = await Promise.all([
    clerk.organizations.getOrganizationMembershipList({
      organizationId: actor.orgId,
      limit: 100,
    }),
    clerk.organizations.getOrganizationInvitationList({
      organizationId: actor.orgId,
      status: ["pending"],
      limit: 100,
    }),
  ]);
  const people: StaffRow[] = members.data.flatMap((membership) => {
    const user = membership.publicUserData;
    if (!user) return [];
    const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
    return [
      {
        kind: "member" as const,
        userId: user.userId,
        name: name || user.identifier,
        email: user.identifier,
        since: membership.createdAt,
        you: user.userId === actor.userId,
      },
    ];
  });
  const invited: StaffRow[] = invitations.data.map((invitation) => ({
    kind: "invited",
    invitationId: invitation.id,
    email: invitation.emailAddress,
    since: invitation.createdAt,
  }));
  return [...people, ...invited];
}

function clerkMessage(error: unknown): string | null {
  if (!isClerkAPIResponseError(error)) return null;
  return error.errors[0]?.longMessage ?? error.errors[0]?.message ?? null;
}

export async function invite(
  actor: WmsActor,
  rawEmail: string,
  origin: string,
): Promise<StaffResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, text: "Enter a full email address." };
  const clerk = await clerkClient();
  try {
    await clerk.organizations.createOrganizationInvitation({
      organizationId: actor.orgId,
      emailAddress: email,
      role: "org:member",
      privateMetadata: { invitedBy: actor.userId },
      redirectUrl: `${origin}/sign-up`,
    });
    return { ok: true, text: `Invited ${email}. The email link opens warehouse sign-up.` };
  } catch (error) {
    return {
      ok: false,
      text: clerkMessage(error) ?? `Could not invite ${email}. Try again.`,
    };
  }
}

export async function revoke(actor: WmsActor, invitationId: string): Promise<StaffResult> {
  const clerk = await clerkClient();
  try {
    await clerk.organizations.revokeOrganizationInvitation({
      organizationId: actor.orgId,
      invitationId,
    });
    return { ok: true, text: "Invitation revoked." };
  } catch (error) {
    return { ok: false, text: clerkMessage(error) ?? "Could not revoke the invitation." };
  }
}

export async function remove(actor: WmsActor, userId: string): Promise<StaffResult> {
  if (userId === actor.userId) {
    return { ok: false, text: "You can't remove yourself. Ask another staff member." };
  }
  const clerk = await clerkClient();
  try {
    await clerk.organizations.deleteOrganizationMembership({
      organizationId: actor.orgId,
      userId,
    });
    return { ok: true, text: "Removed. Their warehouse access ends within a minute." };
  } catch (error) {
    return { ok: false, text: clerkMessage(error) ?? "Could not remove that person." };
  }
}
