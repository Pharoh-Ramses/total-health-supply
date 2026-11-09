import { AppAnchor } from "@/components/app-anchor";
import type { ReactNode } from "react";

import {
  CONTACT_ADDRESS,
  CONTACT_EMAIL,
  CONTACT_MAP_URL,
  CONTACT_OFFICE_HOURS,
  CONTACT_PHONE,
  CONTACT_PHONE_HREF,
} from "@/lib/contact-config";

function ContactDetail({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <h2 className="font-display text-sm font-semibold text-ink">{label}</h2>
      <div className="mt-2 font-display text-sm text-ink-secondary">{children}</div>
    </div>
  );
}

export function ContactDetails() {
  return (
    <aside className="rounded-lg border border-border bg-surface p-6 lg:p-8">
      <h2 className="font-display text-lg font-semibold text-ink">
        Reach our team
      </h2>
      <p className="mt-2 text-pretty text-sm text-ink-secondary">
        Prefer to call or email? We&apos;re here during business hours and
        respond to every message.
      </p>

      <div className="mt-8 space-y-6">
        <ContactDetail label="Address">
          <address className="not-italic">
            <p>{CONTACT_ADDRESS.line1}</p>
            <p>{CONTACT_ADDRESS.cityStateZip}</p>
          </address>
          <AppAnchor
            href={CONTACT_MAP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex min-h-11 items-center text-primary transition-colors hover:text-primary-hover sm:mt-2 sm:min-h-0"
          >
            Get directions
          </AppAnchor>
        </ContactDetail>

        <ContactDetail label="Phone">
          <a
            href={CONTACT_PHONE_HREF}
            className="inline-flex min-h-11 items-center text-primary transition-colors hover:text-primary-hover sm:min-h-0"
          >
            {CONTACT_PHONE}
          </a>
        </ContactDetail>

        <ContactDetail label="Email">
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="inline-flex min-h-11 items-center break-all text-primary transition-colors hover:text-primary-hover sm:min-h-0"
          >
            {CONTACT_EMAIL}
          </a>
        </ContactDetail>

        <ContactDetail label="Office hours">{CONTACT_OFFICE_HOURS}</ContactDetail>
      </div>
    </aside>
  );
}
