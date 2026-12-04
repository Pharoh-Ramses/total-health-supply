import Link from "next/link";
import type { ReactNode } from "react";

import { TURNAROUND } from "@/lib/members/onboarding";

const steps = (email: string | null): Array<{ title: string; body: ReactNode }> => [
  { title: "We review your practice", body: `Our team checks your details, ${TURNAROUND}.` },
  {
    title: "We verify the license",
    body: "If you asked for prescription access, we verify the license with the state board.",
  },
  {
    title: "We keep you posted",
    body: (
      <>
        We email you
        {email ? (
          <>
            {" "}
            at <span className="font-medium text-ink [overflow-wrap:anywhere]">{email}</span>
          </>
        ) : null}{" "}
        at each step. Track it anytime on your{" "}
        <Link href="/account/practice" className="font-medium text-primary hover:underline">
          Membership page
        </Link>
        .
      </>
    ),
  },
];

export function WhatHappensNext({ email }: { email: string | null }) {
  return (
    <section aria-labelledby="what-happens-next" className="rounded-xl border border-border bg-surface p-5 sm:p-6">
      <h2 id="what-happens-next" className="font-display text-base font-semibold text-ink">
        What happens next
      </h2>
      <ol className="mt-4 space-y-4">
        {steps(email).map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary-subtle font-display text-xs font-semibold tabular-nums text-primary"
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-ink">{step.title}</p>
              <p className="mt-0.5 font-display text-sm leading-relaxed text-ink-secondary">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
