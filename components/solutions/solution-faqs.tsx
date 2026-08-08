import type { SolutionFaq } from "@/lib/payload/practice-solution-types";

type SolutionFaqsProps = {
  headline: string;
  faqs: SolutionFaq[];
};

export function SolutionFaqs({ headline, faqs }: SolutionFaqsProps) {
  if (faqs.length === 0) return null;

  return (
    <section
      className="border-t border-border bg-surface/30"
      aria-label={headline}
    >
      <div className="mx-auto w-full max-w-3xl px-6 py-16">
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          {headline}
        </h2>
        <div className="mt-8 divide-y divide-border border-y border-border">
          {faqs.map((faq, index) => (
            <details
              key={faq.id ?? `${faq.question}-${index}`}
              className="group py-1"
            >
              <summary className="cursor-pointer list-none py-4 font-display text-base font-medium text-ink outline-none marker:content-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg [&::-webkit-details-marker]:hidden">
                <span className="flex items-start justify-between gap-4">
                  <span>{faq.question}</span>
                  <span
                    aria-hidden
                    className="mt-0.5 shrink-0 font-display text-lg leading-none text-muted transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </span>
              </summary>
              <div className="pb-5 pr-8 text-pretty text-ink-secondary">
                {faq.answer}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
