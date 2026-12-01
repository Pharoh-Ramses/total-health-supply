import Link from "next/link";

import { PageHeader, Section, linkClass } from "@/components/ui";

import { SetupStatus } from "./setup-status";

export default function SettingsPage() {
  return (
    <div className="space-y-8">
      <PageHeader title="Settings">
        System setup health, integrations, and secondary administration.
      </PageHeader>
      <SetupStatus />
      <Section title="Connections">
        <ul className="space-y-3">
          <li>
            <Link className={linkClass} href="/quickbooks">
              QuickBooks connection and saved inventory comparison
            </Link>
          </li>
          <li>
            <Link className={linkClass} href="/settings/quickbooks-posting">
              Pushing to QuickBooks: what pushes, and its delivery jobs
            </Link>
          </li>
        </ul>
        <p className="text-sm text-ink-secondary">
          ShipStation labels are printed in ShipStation. Sending requires its
          API key and warehouse configuration on the backend.
        </p>
      </Section>
      <Section title="Administration">
        <ul className="space-y-3">
          <li>
            <Link className={linkClass} href="/settings/staff">
              Staff who can sign in to the warehouse
            </Link>
          </li>
          <li>
            <Link className={linkClass} href="/settings/salespeople">
              Salespeople the shop offers when a practice joins
            </Link>
          </li>
          <li>
            <Link className={linkClass} href="/settings/forms">
              Form notification recipients and confirmation emails
            </Link>
          </li>
          <li>
            <Link className={linkClass} href="/intake">
              Website inquiries and recorded contact requests
            </Link>
          </li>
          <li>
            <Link className={linkClass} href="/channels">
              Channel eligibility reference
            </Link>
          </li>
        </ul>
      </Section>
    </div>
  );
}
