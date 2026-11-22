import Link from "next/link";
import { PortalFrame } from "@/components/account/portal-frame";
import { getAccountPortal } from "@/lib/commerce/account";
function phone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return local.length === 10
    ? `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`
    : raw;
}

export default async function PracticePage() {
  const portal = await getAccountPortal();
  if (portal.kind !== "client")
    return <PortalFrame title="Practice details">{null}</PortalFrame>;
  const { client } = portal;
  return (
    <PortalFrame
      title="Practice details"
      description="The details behind your Total Health Supply membership."
    >
      <section className="rounded-xl border border-border p-6">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              {client.membership} membership
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold">
              {client.name}
            </h2>
          </div>
          {client.canEditPractice && (
            <Link
              href="/welcome?edit=1"
              className="text-sm text-primary hover:underline"
            >
              {client.membership === "declined"
                ? "Update details & reapply →"
                : "Edit practice details →"}
            </Link>
          )}
        </div>
        {client.membership === "declined" && client.declineReason ? (
          <div className="mt-6 rounded-lg border border-danger/30 bg-danger-subtle p-4 text-sm">
            <p className="font-semibold text-danger">Review note</p>
            <p className="mt-1 text-ink-secondary">{client.declineReason}</p>
          </div>
        ) : null}
        {client.practice ? (
          <dl className="mt-8 grid gap-6 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted">Practice address</dt>
              <dd className="mt-2">
                {client.practice.address.address1}
                <br />
                {client.practice.address.address2 && (
                  <>
                    {client.practice.address.address2}
                    <br />
                  </>
                )}
                {client.practice.address.city}, {client.practice.address.state}{" "}
                {client.practice.address.postcode}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Phone</dt>
              <dd className="mt-2 tabular-nums">
                <a
                  href={`tel:${client.practice.phone}`}
                  className="hover:text-primary hover:underline"
                >
                  {phone(client.practice.phone)}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">License</dt>
              <dd className="mt-2">
                {client.practice.licenseNumber} · {client.practice.licenseState}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-6 text-ink-secondary">
            Practice details are managed by customer care. Contact us to update
            them.
          </p>
        )}
      </section>
    </PortalFrame>
  );
}
