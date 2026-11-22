import Link from "next/link";
import { AccountShell } from "./account-shell";
import { getAccountPortal } from "@/lib/commerce/account";
export async function PortalFrame({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const portal = await getAccountPortal();
  return (
    <AccountShell
      title={title}
      description={description}
      actions={portal.kind === "client" ? actions : undefined}
      company={portal.kind === "client" ? portal.client : undefined}
    >
      {portal.kind === "join_requested" ? (
        <section className="rounded-xl border border-border bg-bg p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Access requested
          </p>
          <h2 className="mt-3 font-display text-2xl">
            Waiting to link your practice
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-ink-secondary">
            Your email ({portal.email}) matches an existing practice on Total
            Health Supply. Our team will confirm your request and email you once
            you are linked.
          </p>
          <ul className="mt-5 max-w-xl space-y-2">
            {portal.practices.map((practice) => (
              <li
                key={practice.clientId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-sm"
              >
                <span className="font-semibold text-ink">{practice.name}</span>
                <span className="text-xs text-muted">
                  Requested{" "}
                  {new Date(practice.requestedAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-ink-secondary">
            <Link
              href="/welcome?new=1"
              className="font-medium text-primary hover:underline"
            >
              Applying for a different practice? Start a new application
            </Link>
          </p>
        </section>
      ) : portal.kind !== "client" ? (
        <section className="rounded-xl border border-border bg-bg p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Your practice starts here
          </p>
          <h2 className="mt-3 font-display text-2xl">
            Welcome to Total Health Supply
          </h2>
          <p className="mt-3 max-w-xl text-ink-secondary">
            Connect your practice to manage products, team members, and pricing
            in one place.
          </p>
          <Link
            href="/welcome"
            className="mt-6 inline-flex rounded-md bg-primary px-5 py-3 text-white"
          >
            Complete your practice profile
          </Link>
        </section>
      ) : (
        <>
          {portal.client.membership === "pending" && (
            <div
              role="status"
              className="mb-6 rounded-lg border border-primary/20 bg-primary-subtle p-4 text-sm leading-6 text-ink"
            >
              <p className="font-semibold">
                Your practice application is in review.
              </p>
              <p className="mt-1 text-ink-secondary">
                Our team typically reviews applications within one business day
                and emails you when approved. You can save products and request
                pricing while you wait; negotiated prices and team invitations
                apply once approved.
              </p>
            </div>
          )}
          {portal.client.membership === "declined" && (
            <div
              role="status"
              className="mb-6 rounded-lg border border-danger/30 bg-danger-subtle p-4 text-sm leading-6 text-ink"
            >
              <p className="font-semibold text-danger">
                Your practice membership was declined.
              </p>
              {portal.client.declineReason ? (
                <p className="mt-1 text-ink">{portal.client.declineReason}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {portal.client.canEditPractice ? (
                  <Link
                    href="/welcome?edit=1"
                    className="font-semibold text-primary hover:underline"
                  >
                    Update details &amp; reapply
                  </Link>
                ) : null}
                <Link
                  href="/contact"
                  className="font-medium text-ink-secondary hover:text-ink hover:underline"
                >
                  Contact customer care
                </Link>
              </div>
            </div>
          )}
          {children}
        </>
      )}
    </AccountShell>
  );
}
