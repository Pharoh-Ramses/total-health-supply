import Link from "next/link";

import { PortalFrame } from "@/components/account/portal-frame";
import { ApplicationReceipt } from "@/components/membership/application-receipt";
import { MembershipTracker } from "@/components/membership/membership-tracker";
import { getAccountPortal } from "@/lib/commerce/account";
import { businessToday, stateName } from "@/lib/members/prescription";
import { getLicenseUploadsAvailable, getMemberStatus } from "@/lib/members/queries";

function phone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return local.length === 10
    ? `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`
    : raw;
}

const TITLE = "Membership";

type PageProps = { searchParams: Promise<{ applied?: string }> };

export default async function MembershipPage({ searchParams }: PageProps) {
  const [portal, { applied }] = await Promise.all([getAccountPortal(), searchParams]);
  if (portal.kind !== "client") return <PortalFrame title={TITLE}>{null}</PortalFrame>;
  const [status, uploadsAvailable] = await Promise.all([getMemberStatus(), getLicenseUploadsAvailable()]);
  const { client, me } = portal;
  const signupContact = status.kind === "member" ? status.signup?.contactName : undefined;

  return (
    <PortalFrame
      title={TITLE}
      description="Where your application stands, and the details behind your membership."
      membershipNotice={false}
    >
      {status.kind === "member" && applied === "1" && status.client.membership === "pending" ? (
        <div className="mb-6">
          <ApplicationReceipt
            practiceName={status.client.name}
            email={me.email}
            rxRequests={status.rx.licenses.flatMap((license) =>
              license.review.status === "requested"
                ? [{ state: license.state, practitioner: license.practitioner }]
                : license.renewal && !license.renewal.declined
                  ? [{ state: license.state, practitioner: license.renewal.practitioner }]
                  : [],
            )}
            trackLink={false}
          />
        </div>
      ) : null}
      {status.kind === "member" ? (
        <MembershipTracker
          member={status}
          email={me.email}
          canEditPractice={client.canEditPractice}
          today={businessToday()}
          uploadsAvailable={uploadsAvailable}
          requestDefaults={{
            state: client.practice?.licenseState ?? "",
            number: client.practice?.licenseNumber ?? "",
            practitioner: signupContact ?? (me.name === me.email ? "" : me.name),
          }}
        />
      ) : null}

      <section aria-labelledby="practice-details" className="mt-6 rounded-xl border border-border bg-bg p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 id="practice-details" className="font-display text-lg font-semibold text-ink">
            Practice details
          </h2>
          {client.canEditPractice && client.membership !== "declined" ? (
            <Link href="/welcome?edit=1" className="font-display text-sm font-medium text-primary hover:underline">
              Edit practice details
            </Link>
          ) : null}
        </div>
        <dl className="mt-5 grid gap-6 font-display text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Practice name</dt>
            <dd className="mt-1.5 font-medium text-ink">{client.name}</dd>
          </div>
          {client.practice ? (
            <>
              <div>
                <dt className="text-muted">Phone</dt>
                <dd className="mt-1.5 tabular-nums">
                  <a href={`tel:${client.practice.phone}`} className="hover:text-primary hover:underline">
                    {phone(client.practice.phone)}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-muted">Practice address</dt>
                <dd className="mt-1.5">
                  {client.practice.address.address1}
                  <br />
                  {client.practice.address.address2 ? (
                    <>
                      {client.practice.address.address2}
                      <br />
                    </>
                  ) : null}
                  {client.practice.address.city}, {client.practice.address.state} {client.practice.address.postcode}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Practice license</dt>
                <dd className="mt-1.5">
                  {client.practice.licenseNumber} · {stateName(client.practice.licenseState)}
                </dd>
              </div>
            </>
          ) : null}
        </dl>
        {client.practice ? null : (
          <p className="mt-5 text-sm text-ink-secondary">
            Practice details are managed by customer care. Contact us to update them.
          </p>
        )}
      </section>
    </PortalFrame>
  );
}
