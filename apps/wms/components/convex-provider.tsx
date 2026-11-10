"use client";

import { useAuth } from "@clerk/nextjs";
import { AuthLoading, Authenticated, ConvexReactClient, Unauthenticated } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { type ReactNode, useMemo } from "react";

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  const client = useMemo(
    () => (url ? new ConvexReactClient(url) : null),
    [url],
  );

  if (!client) {
    return (
      <Notice title="Convex is not configured">
        From <code className="rounded bg-surface px-1.5 py-0.5">packages/backend</code>{" "}
        run <code className="rounded bg-surface px-1.5 py-0.5">npm run dev:backend</code>,
        then set <code className="rounded bg-surface px-1.5 py-0.5">NEXT_PUBLIC_CONVEX_URL</code>{" "}
        in <code className="rounded bg-surface px-1.5 py-0.5">apps/wms/.env.local</code>.
      </Notice>
    );
  }

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <AuthLoading>
        <p className="mx-auto max-w-xl px-6 py-16 text-sm text-ink-secondary">Signing in to the warehouse data.</p>
      </AuthLoading>
      <Authenticated>{children}</Authenticated>
      <Unauthenticated>
        <Notice title="Convex did not accept this sign-in">
          The Clerk instance needs a JWT template named{" "}
          <code className="rounded bg-surface px-1.5 py-0.5">convex</code>, and this Convex deployment&apos;s{" "}
          <code className="rounded bg-surface px-1.5 py-0.5">CLERK_JWT_ISSUER_DOMAIN</code> must name the same Clerk
          instance as <code className="rounded bg-surface px-1.5 py-0.5">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code>. See
          docs/wms-staff-workflow.md.
        </Notice>
      </Unauthenticated>
    </ConvexProviderWithClerk>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-6 py-16">
      <p className="font-display text-sm font-medium text-primary">WMS</p>
      <h1 className="mt-3 font-display text-3xl font-semibold text-ink">{title}</h1>
      <p className="mt-4 text-sm leading-6 text-ink-secondary">{children}</p>
    </div>
  );
}
