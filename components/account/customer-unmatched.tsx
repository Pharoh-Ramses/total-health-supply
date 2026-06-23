import Link from "next/link";

type CustomerUnmatchedProps = {
  email: string | null;
};

export function CustomerUnmatched({ email }: CustomerUnmatchedProps) {
  return (
    <div className="rounded-lg border border-border bg-surface px-6 py-8">
      <h2 className="font-display text-lg font-semibold text-ink">
        We couldn&apos;t find order history for this account
      </h2>
      <p className="mt-2 max-w-2xl text-pretty text-sm text-ink-secondary">
        {email ? (
          <>
            You&apos;re signed in as <span className="font-medium text-ink">{email}</span>,
            but we don&apos;t have a matching customer record from the previous store yet.
          </>
        ) : (
          <>Your account doesn&apos;t have an email address attached.</>
        )}{" "}
        If you&apos;ve ordered with us before, try signing in with the same email
        address you used on the previous site, or contact support to link your account.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/products"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Browse catalog
        </Link>
        <Link
          href="/account/settings"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          Account settings
        </Link>
      </div>
    </div>
  );
}
