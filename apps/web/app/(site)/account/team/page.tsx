import { api } from "@ths/backend/api";
import { PortalFrame } from "@/components/account/portal-frame";
import { InviteForm, RemoveTeamMember } from "@/components/account/team-form";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";
export default async function TeamPage() {
  const portal = await getAccountPortal();
  if (portal.kind !== "client")
    return <PortalFrame title="Team">{null}</PortalFrame>;
  const team = await (await accountClient()).query(api.account.team, {});
  return (
    <PortalFrame
      title="Team"
      description="The people who order for your practice."
    >
      <ul className="mb-8 divide-y divide-border rounded-xl border border-border">
        {team.map((user) => (
          <li
            className="flex flex-wrap items-center justify-between gap-4 p-5"
            key={user.email}
          >
            <div>
              <p className="font-semibold">
                {user.name}
                {user.isMe ? " (you)" : ""}
              </p>
              <p className="mt-1 text-sm text-ink-secondary">{user.email}</p>
              <p className="mt-2 text-xs text-muted">
                {user.signedIn ? "Active account" : "Awaiting first sign-in"} ·
                Joined via {user.joined.via.replaceAll("_", " ")}
              </p>
            </div>
            {user.canRemove && <RemoveTeamMember email={user.email} />}
          </li>
        ))}
      </ul>
      <InviteForm approved={portal.client.membership === "approved"} />
    </PortalFrame>
  );
}
