import type { SolutionWhoItsForItem } from "@/lib/content/practice-solution-types";

type SolutionWhoItsForProps = {
  headline: string;
  items: SolutionWhoItsForItem[];
};

export function SolutionWhoItsFor({ headline, items }: SolutionWhoItsForProps) {
  if (items.length === 0) return null;

  return (
    <section className="border-b border-border bg-bg">
      <div className="mx-auto w-full max-w-7xl px-6 py-14">
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          {headline}
        </h2>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, index) => (
            <li
              key={item.id ?? `${item.text}-${index}`}
              className="flex gap-3 rounded-md border border-border bg-surface/40 px-4 py-3"
            >
              <span
                aria-hidden
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
              />
              <span className="text-pretty text-ink-secondary">{item.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
