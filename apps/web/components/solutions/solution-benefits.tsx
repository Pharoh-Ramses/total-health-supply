import type { SolutionBenefit } from "@/lib/content/practice-solution-types";

type SolutionBenefitsProps = {
  headline: string;
  benefits: SolutionBenefit[];
};

export function SolutionBenefits({ headline, benefits }: SolutionBenefitsProps) {
  if (benefits.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-7xl px-6 py-16">
      <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
        {headline}
      </h2>
      <ul className="mt-10 grid gap-6 lg:grid-cols-3">
        {benefits.map((benefit) => (
          <li
            key={benefit.title}
            className="border-t border-border pt-5"
          >
            <h3 className="font-display text-lg font-semibold text-ink">
              {benefit.title}
            </h3>
            <p className="mt-3 text-pretty text-ink-secondary">
              {benefit.description}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
