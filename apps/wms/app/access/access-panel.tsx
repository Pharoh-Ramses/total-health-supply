"use client";

import { useOrganizationList, UserButton } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { claimAdminOrganization } from "@/app/access/actions";

export function AccessPanel({
  organizationId,
  isMember,
  canClaim,
}: {
  organizationId: string | null;
  isMember: boolean;
  canClaim: boolean;
}) {
  const router = useRouter();
  const { isLoaded, setActive, userInvitations } = useOrganizationList({
    userInvitations: { status: "pending" },
  });
  const invitation = userInvitations.data?.find(
    (entry) => entry.publicOrganizationData.id === organizationId,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openOrganization(nextOrganizationId: string) {
    if (!setActive) return;
    await setActive({ organization: nextOrganizationId });
    router.replace("/");
    router.refresh();
  }

  useEffect(() => {
    if (!isMember || !organizationId || !isLoaded || !setActive) return;
    let cancelled = false;
    void setActive({ organization: organizationId }).then(() => {
      if (cancelled) return;
      router.replace("/");
      router.refresh();
    });
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isMember, organizationId, router, setActive]);

  async function onClaim() {
    setPending(true);
    setError(null);
    try {
      const result = await claimAdminOrganization();
      if ("error" in result) {
        setError(result.error);
        return;
      }
      await openOrganization(result.organizationId);
    } catch {
      setError("The warehouse organization could not be opened. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function onAccept() {
    if (!invitation) return;
    setPending(true);
    setError(null);
    try {
      const accepted = await invitation.accept();
      await openOrganization(accepted.publicOrganizationData.id);
    } catch {
      setError("The invitation could not be accepted. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-8">
      {isMember && organizationId ? (
        <>
          <p className="text-ink-secondary">Opening the warehouse.</p>
          <button
            type="button"
            className="mt-6 h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:opacity-60"
            disabled={!isLoaded || pending}
            onClick={() => {
              setPending(true);
              void openOrganization(organizationId).finally(() => setPending(false));
            }}
          >
            Continue
          </button>
        </>
      ) : canClaim ? (
        <>
          <p className="text-ink-secondary">
            THS Admin does not have a member yet. This account can take the first admin seat.
          </p>
          <button
            type="button"
            className="mt-6 h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:opacity-60"
            disabled={pending || !isLoaded}
            onClick={() => void onClaim()}
          >
            {pending ? "Joining…" : "Join THS Admin"}
          </button>
        </>
      ) : invitation ? (
        <>
          <p className="text-ink-secondary">
            You were invited to join THS Admin as warehouse staff.
          </p>
          <button
            type="button"
            className="mt-6 h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:opacity-60"
            disabled={pending || !isLoaded}
            onClick={() => void onAccept()}
          >
            {pending ? "Joining…" : "Accept and open the warehouse"}
          </button>
        </>
      ) : (
        <p className="text-ink-secondary">
          This account is signed in, and it is not a member of THS Admin. Ask a staff member to
          invite this email from Settings, then sign in again.
        </p>
      )}
      {error ? (
        <p role="alert" className="mt-4 text-sm text-primary">
          {error}
        </p>
      ) : null}
      <div className="mt-8 flex items-center gap-3">
        <UserButton />
        <span className="text-sm text-ink-secondary">Switch account</span>
      </div>
    </div>
  );
}
