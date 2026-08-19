"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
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
        <p className="mt-4 text-ink-secondary">
          From <code>packages/backend</code> run <code>npx convex dev</code>,
          then set <code>NEXT_PUBLIC_CONVEX_URL</code> in{" "}
          <code>apps/wms/.env.local</code>.
        </p>
      </div>
    );
  }

  return <ConvexProvider client={client}>{children}</ConvexProvider>;
}
