import Link from "next/link";

type CustomerUnmatchedProps = {
  email: string | null;
};

export function CustomerUnmatched({ email }: CustomerUnmatchedProps) {
  return (
    <div className="rounded-lg border border-border bg-surface px-6 py-8">
      <h2 className="font-display text-lg font-semibold text-ink">
        Finish setting up your account
      </h2>
      <p className="mt-2 max-w-2xl text-pretty text-sm text-ink-secondary">
        {email ? (
          <>
            You&apos;re signed in as <span className="font-medium text-ink">{email}</span>,
            but we could not create a customer profile yet.
          </>
        ) : (
          <>
            Your sign-in is missing an email address, so we cannot attach order
            history, reorders, or Subscribe &amp; Save settings.
          </>
        )}{" "}
        Add an email in profile settings, then refresh this page. Once checkout
        completes — including Square sandbox — orders appear in one history here.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/account/settings"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Profile &amp; security
        </Link>
        <Link
          href="/products"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          Browse catalog
        </Link>
      </div>
    </div>
  );
}
