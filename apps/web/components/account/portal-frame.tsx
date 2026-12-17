import type { RxStanding } from "@ths/backend/licenses";
import Link from "next/link";
import { AccountShell } from "./account-shell";
import { ZoneLink } from "@/components/zone-link";
import { getAccountPortal, type AccountPortal } from "@/lib/commerce/account";
import { businessToday, listStates, RX_STEP_ID, rxNotices } from "@/lib/members/prescription";
import { TURNAROUND } from "@/lib/members/onboarding";
import { getMemberStatus } from "@/lib/members/queries";

export async function PortalFrame({
  title,
  description,
  actions,
  personal = false,
  membershipNotice = true,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  personal?: boolean;
  /** The membership page tracks the application itself, so it leaves the notice out. */
  membershipNotice?: boolean;
  children: React.ReactNode;
}) {
  const portal = await getAccountPortal();
  const showPersonalContentBeforeSetup =
    personal && portal.kind !== "client" && portal.kind !== "signed_out_of_shop";
  const status = portal.kind === "client" && membershipNotice ? await getMemberStatus() : null;
  const rx = status?.kind === "member" ? status.rx.standing : null;
  return (
    <AccountShell
      title={title}
      description={description}
      actions={portal.kind === "client" || showPersonalContentBeforeSetup ? actions : undefined}
      company={portal.kind === "client" ? portal.client : undefined}
    >
      {showPersonalContentBeforeSetup ? children : null}
      {portal.kind === "signed_out_of_shop" ? (
        <section className="rounded-xl border border-border bg-bg p-6 text-sm leading-6">
          <h2 className="font-semibold">We couldn’t open your shop account</h2>
          <p className="mt-2 text-ink-secondary">
            Check your email address in{" "}
            <Link className={trackLink} href="/account/settings">Profile &amp; security</Link>.
            If you still need help,{" "}
            <ZoneLink className={trackLink} href="/contact">contact customer care</ZoneLink>.
          </p>
        </section>
      ) : portal.kind === "join_requested" ? (
        <JoinRequested portal={portal} compact={showPersonalContentBeforeSetup} />
      ) : portal.kind !== "client" ? (
        <StartPractice compact={showPersonalContentBeforeSetup} />
      ) : membershipNotice ? (
        <MembershipNotice client={portal.client} rx={rx} />
      ) : null}
      {portal.kind === "client" ? children : null}
    </AccountShell>
  );
}

const compactNotice =
  "mt-6 rounded-lg border border-primary/20 bg-primary-subtle p-4 text-sm leading-6 text-ink";

function JoinRequested({
  portal,
  compact,
}: {
  portal: Extract<AccountPortal, { kind: "join_requested" }>;
  compact: boolean;
}) {
  if (compact)
    return (
      <div role="status" className={compactNotice}>
        <p className="font-semibold">Waiting to link your practice</p>
        <p className="mt-1 text-ink-secondary">
          We&apos;ll email {portal.email} once you&apos;re linked to{" "}
          {portal.practices.map((practice) => practice.name).join(", ")}. Your
          own orders and addresses are available in the meantime.
        </p>
      </div>
    );
  return (
    <section className="rounded-xl border border-border bg-bg p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-widest text-primary">
        Access requested
      </p>
      <h2 className="mt-3 font-display text-2xl">
        Waiting to link your practice
      </h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-ink-secondary">
        Your email ({portal.email}) matches an existing practice on Total Health
        Supply. Our team will confirm your request and email you once you are
        linked.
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
  );
}

function StartPractice({ compact }: { compact: boolean }) {
  if (compact)
    return (
      <div className={compactNotice}>
        <p className="text-ink-secondary">
          <span className="font-semibold text-ink">
            Ordering for a practice?
          </span>{" "}
          Apply for free to save supplies and request pricing. Approved practices
          can invite colleagues and use negotiated prices.
        </p>
        <Link
          href="/welcome"
          className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
        >
          Complete your practice profile
        </Link>
      </div>
    );
  return (
    <section className="rounded-xl border border-border bg-bg p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-widest text-primary">
        Your practice starts here
      </p>
      <h2 className="mt-3 font-display text-2xl">
        Welcome to Total Health Supply
      </h2>
      <p className="mt-3 max-w-xl text-ink-secondary">
        Connect your practice to manage products, team members, and pricing in
        one place.
      </p>
      <Link
        href="/welcome"
        className="mt-6 inline-flex rounded-md bg-primary px-5 py-3 text-white"
      >
        Complete your practice profile
      </Link>
    </section>
  );
}

const trackLink = "font-semibold text-primary hover:underline";

function MembershipNotice({
  client,
  rx,
}: {
  client: Extract<AccountPortal, { kind: "client" }>["client"];
  rx: RxStanding | null;
}) {
  const requested = [...new Set([...(rx?.requested ?? []), ...(rx?.renewing ?? [])])];
  if (client.membership === "pending")
    return (
      <div
        role="status"
        className="mb-6 rounded-lg border border-primary/20 bg-primary-subtle p-4 text-sm leading-6 text-ink"
      >
        <p className="font-semibold">Your practice application is in review.</p>
        <p className="mt-1 text-ink-secondary">
          Our team reviews each application, {TURNAROUND}, and emails you the
          decision.{" "}
          {requested.length > 0
            ? `We're also verifying your ${listStates(requested)} ${requested.length === 1 ? "license" : "licenses"} for prescription access. `
            : null}
          You can save products and request pricing while you wait; negotiated
          prices and team invitations apply once approved.
        </p>
        <Link
          href="/account/practice"
          className={`mt-2 inline-flex min-h-11 items-center ${trackLink}`}
        >
          Track your application
        </Link>
      </div>
    );
  if (client.membership === "declined")
    return (
      <div
        role="status"
        className="mb-6 rounded-lg border border-danger/30 bg-danger-subtle p-4 text-sm leading-6 text-ink"
      >
        <p className="font-semibold text-danger">
          Your practice membership was declined.
        </p>
        {client.declineReason ? (
          <>
            <p className="mt-2 text-xs font-semibold text-danger">Note from our team</p>
            <p className="text-ink">{client.declineReason}</p>
          </>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          {client.canEditPractice ? (
            <Link
              href="/welcome?edit=1"
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 font-semibold text-bg transition-colors hover:bg-primary-hover"
            >
              Update details &amp; reapply
            </Link>
          ) : null}
          <ZoneLink
            href="/contact"
            className="inline-flex min-h-11 items-center font-medium text-ink-secondary hover:text-ink hover:underline"
          >
            Contact customer care
          </ZoneLink>
        </div>
      </div>
    );
  const notices = rx ? rxNotices(rx, businessToday()) : [];
  if (notices.length > 0)
    return (
      <div className="mb-6 space-y-3">
        {notices.map((notice) => (
          <div
            key={notice.text}
            role="status"
            className={
              notice.tone === "warning"
                ? "flex flex-wrap items-center justify-between gap-x-4 rounded-lg border border-warning-ink/25 bg-warning-bg px-4 py-2 text-sm leading-6 text-ink"
                : "flex flex-wrap items-center justify-between gap-x-4 rounded-lg border border-primary/20 bg-primary-subtle px-4 py-2 text-sm leading-6 text-ink"
            }
          >
            <p className="py-1.5 font-semibold">{notice.text}</p>
            <Link
              href={notice.href}
              className={`inline-flex min-h-11 items-center ${trackLink}`}
            >
              {notice.action}
            </Link>
          </div>
        ))}
      </div>
    );
  if (rx?.todo === "add_license")
    return (
      <div
        role="status"
        className="mb-6 rounded-lg border border-warning-ink/25 bg-warning-bg p-4 text-sm leading-6 text-ink"
      >
        <p className="font-semibold">Add your prescription license.</p>
        <p className="mt-1 text-ink-secondary">
          Your practice has ordered prescription products before, but we have
          no license on file. Add it so we can verify it with the state board.
        </p>
        <Link
          href={`/account/practice#${RX_STEP_ID}`}
          className={`mt-2 inline-flex min-h-11 items-center ${trackLink}`}
        >
          Add your license
        </Link>
      </div>
    );
  return null;
}
