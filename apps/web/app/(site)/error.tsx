"use client";

export default function SiteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[50vh] w-full max-w-lg flex-col justify-center px-6 py-16">
      <p className="font-display text-sm font-medium text-primary">
        Total Health Supply
      </p>
      <h1 className="mt-3 font-display text-3xl font-semibold text-ink">
        Something went wrong
      </h1>
      <p className="mt-4 text-sm leading-6 text-ink-secondary">
        The storefront hit a server error. If this is a fresh Vercel deploy,
        confirm{" "}
        <code className="rounded bg-surface px-1.5 py-0.5">DATABASE_URL</code>,{" "}
        <code className="rounded bg-surface px-1.5 py-0.5">PAYLOAD_SECRET</code>
        , and Clerk keys are set on the Vercel project, then check{" "}
        <code className="rounded bg-surface px-1.5 py-0.5">/api/health</code>.
      </p>
      {error.digest ? (
        <p className="mt-3 font-mono text-xs text-ink-secondary">
          Digest: {error.digest}
        </p>
      ) : null}
      <button
        type="button"
        onClick={reset}
        className="mt-8 inline-flex h-10 w-fit items-center justify-center rounded-md bg-ink px-4 font-display text-sm font-medium text-bg"
      >
        Try again
      </button>
    </div>
  );
}
