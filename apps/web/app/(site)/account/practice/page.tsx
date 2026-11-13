import Link from "next/link";
import { PortalFrame } from "@/components/account/portal-frame";
import { getAccountPortal } from "@/lib/commerce/account";
export default async function PracticePage() {
  const portal = await getAccountPortal();
  if (portal.kind !== "client")
    return <PortalFrame title="Practice">{null}</PortalFrame>;
  const { client } = portal;
  return (
    <PortalFrame
      title="Practice"
      description="The details behind your Total Health Supply membership."
    >
      <section className="rounded-xl border border-border p-6">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-primary">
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
              Edit practice details →
            </Link>
          )}
        </div>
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
              <dd className="mt-2">{client.practice.phone}</dd>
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
