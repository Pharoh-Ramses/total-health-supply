import { AppAnchor } from "@/components/app-anchor";
import { IndividualInterestForm } from "@/components/intake/individual-interest-form";
import { IntakeAvailability } from "@/components/intake/intake-availability";

const HIGHLIGHTS = [
  "Self-pay options for home and personal medical supplies",
  "Insurance benefits review inquiries routed to our support team",
  "Direct follow-up from our Irvine customer care desk",
] as const;

export function IndividualInquirySection() {
  return (
    <section
      className="border-t border-border bg-surface"
      aria-labelledby="individual-inquiry-heading"
    >
      <div className="mx-auto w-full max-w-7xl px-6 py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start lg:gap-14">
          <div>
            <h2
              id="individual-inquiry-heading"
              className="font-display text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.02em] text-ink"
            >
              Individual looking to buy supplies?
            </h2>
            <p className="mt-4 max-w-xl text-pretty text-ink-secondary">
              Patients and caregivers can reach our team directly to ask about
              self-pay supplies or start an insurance benefits review.
            </p>
            <ul className="mt-6 space-y-2.5 border-t border-border pt-6 font-display text-sm text-ink-secondary">
              {HIGHLIGHTS.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 font-display text-sm">
              <AppAnchor
                href="/individual-supplies"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Open individual inquiry page
              </AppAnchor>
              <AppAnchor
                href="/request-a-quote"
                className="font-medium text-ink-secondary underline-offset-4 hover:text-primary hover:underline"
              >
                Ordering for a practice? Request pricing
              </AppAnchor>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-bg p-6 sm:p-8">
            <IntakeAvailability>
              <IndividualInterestForm sourcePath="/" campaign="homepage-individual" />
            </IntakeAvailability>
          </div>
        </div>
      </div>
    </section>
  );
}
