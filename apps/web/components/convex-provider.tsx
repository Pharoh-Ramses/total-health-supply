"use client";

import { useAuth, useOrganization, useOrganizationList } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { type ReactNode, useEffect, useMemo } from "react";

const ADMIN_ORG_SLUG = process.env.NEXT_PUBLIC_WMS_ADMIN_ORG_SLUG || "admin";

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  const client = useMemo(
    () => (url ? new ConvexReactClient(url) : null),
    [url],
  );

  if (!client) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        <p className="font-display text-sm font-medium text-primary">Merchandising</p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-ink">
          Convex is not configured
        </h1>
        <p className="mt-4 text-sm leading-6 text-ink-secondary">
          Run <code className="rounded bg-surface px-1.5 py-0.5">npm run dev:backend</code>{" "}
          and set <code className="rounded bg-surface px-1.5 py-0.5">NEXT_PUBLIC_CONVEX_URL</code>{" "}
          in <code className="rounded bg-surface px-1.5 py-0.5">apps/web/.env.local</code>.
        </p>
      </div>
    );
  }

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <AdminOrganization>{children}</AdminOrganization>
    </ConvexProviderWithClerk>
  );
}

/** Merchandising writes are staff writes, so the session must carry the WMS admin organization. */
function AdminOrganization({ children }: { children: ReactNode }) {
  const { organization, isLoaded: organizationLoaded } = useOrganization();
  const { userMemberships, setActive, isLoaded } = useOrganizationList({ userMemberships: true });
  const admin = userMemberships.data?.find((membership) => membership.organization.slug === ADMIN_ORG_SLUG);
  const active = organization?.slug === ADMIN_ORG_SLUG;

  useEffect(() => {
    if (!active && admin && setActive) void setActive({ organization: admin.organization.id });
  }, [active, admin, setActive]);

  if (!organizationLoaded || !isLoaded || userMemberships.isLoading || (admin && !active)) {
    return <p className="mx-auto max-w-xl px-6 py-16 text-sm text-ink-secondary">Opening merchandising.</p>;
  }
  if (!active) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        <p className="font-display text-sm font-medium text-primary">Merchandising</p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-ink">Staff only</h1>
        <p className="mt-4 text-sm leading-6 text-ink-secondary">
          This account is not a member of the warehouse organization.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}
