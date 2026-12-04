"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { AccountIcon } from "@/components/account/account-icon";
import { TURNAROUND } from "@/lib/members/onboarding";
import { stateName } from "@/lib/members/prescription";

type ApplicationReceiptProps = {
  practiceName: string;
  email: string | null;
  /** The prescription requests that went in with the application. */
  rxRequests: ReadonlyArray<{ state: string; practitioner: string | null }>;
  /** Off on the membership page, which is where the link goes. */
  trackLink?: boolean;
};

/** Confirms that an application went in, and says what happens next. It takes focus at the top of the page. */
export function ApplicationReceipt({ practiceName, email, rxRequests, trackLink = true }: ApplicationReceiptProps) {
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    panel.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      ref={panel}
      role="status"
      tabIndex={-1}
      aria-labelledby="application-sent"
      className="rounded-xl border border-accent/30 bg-accent-subtle/60 p-5 outline-none sm:p-6"
    >
      <div className="flex gap-3 sm:gap-4">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-bg"
        >
          <AccountIcon name="check" className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 id="application-sent" className="font-display text-lg font-semibold text-ink">
            Application sent
          </h2>
          <div className="mt-1.5 space-y-1.5 font-display text-sm leading-relaxed text-ink-secondary">
            <p>We&apos;ll review {practiceName}, {TURNAROUND}.</p>
            {rxRequests.length === 1 ? (
              <p>
                We&apos;ll also verify the {stateName(rxRequests[0].state)} license
                {rxRequests[0].practitioner ? ` for ${rxRequests[0].practitioner}` : ""} with the{" "}
                {stateName(rxRequests[0].state)} board, {TURNAROUND}.
              </p>
            ) : rxRequests.length > 1 ? (
              <div>
                <p>We&apos;ll also verify these licenses with their state boards, {TURNAROUND}:</p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-ink">
                  {rxRequests.map(({ state, practitioner }) => (
                    <li key={state}>
                      <span className="font-medium">{stateName(state)}</span>
                      {practitioner ? <span className="text-ink-secondary"> · {practitioner}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p>
              We&apos;ll email{" "}
              {email ? <span className="font-medium text-ink [overflow-wrap:anywhere]">{email}</span> : "you"} at each
              step.
            </p>
          </div>
          {trackLink ? (
            <Link
              href="/account/practice"
              className="mt-4 inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Track your application
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
