const steps = (email: string | null) => [
  { title: "We review your practice", body: "Typically within one business day." },
  {
    title: "We verify the license",
    body: "If you asked for prescription access, we verify the license with the state board.",
  },
  {
    title: "We keep you posted",
    body: `We email you${email ? ` at ${email}` : ""} at each step. Check your status anytime under Account, then Membership.`,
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
              <p className="mt-0.5 break-words font-display text-sm leading-relaxed text-ink-secondary">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
