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
      {portal.kind !== "client" ? (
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
          {portal.client.membership !== "approved" && (
            <p
              role="status"
              className="mb-6 rounded-lg border border-primary/20 bg-primary-subtle p-4 text-sm leading-6"
            >
              {portal.client.membership === "pending"
                ? "Your practice is awaiting approval."
                : "Your practice membership was declined. Contact customer care for help."}{" "}
              Negotiated prices and team invitations are available after
              approval.
            </p>
          )}
          {children}
        </>
      )}
    </AccountShell>
  );
}
