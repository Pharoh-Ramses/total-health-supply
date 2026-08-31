"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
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
      <div className="mx-auto max-w-xl px-6 py-16">
        <p className="font-display text-sm font-medium text-primary">WMS</p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-ink">
          Convex is not configured
        </h1>
        <p className="mt-4 text-sm leading-6 text-ink-secondary">
          From <code className="rounded bg-surface px-1.5 py-0.5">packages/backend</code>{" "}
          run <code className="rounded bg-surface px-1.5 py-0.5">npm run dev:backend</code>,
          then set <code className="rounded bg-surface px-1.5 py-0.5">NEXT_PUBLIC_CONVEX_URL</code>{" "}
          in <code className="rounded bg-surface px-1.5 py-0.5">apps/wms/.env.local</code>.
        </p>
      </div>
    );
  }

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}
