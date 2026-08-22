import type { Testimonial } from "@/lib/content/homepage-types";

type TestimonialsSectionProps = {
  headline: string;
  testimonials: Testimonial[];
};

export function TestimonialsSection({
  headline,
  testimonials,
}: TestimonialsSectionProps) {
  if (testimonials.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-7xl px-6 py-16">
      <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
        {headline}
      </h2>
      <ul className="mt-10 grid gap-6 lg:grid-cols-3">
        {testimonials.map((item) => (
          <li
            key={`${item.author}-${item.quote.slice(0, 24)}`}
            className="flex flex-col rounded-lg border border-border bg-bg p-6"
          >
            <blockquote className="flex-1 text-pretty text-ink-secondary">
              &ldquo;{item.quote}&rdquo;
            </blockquote>
            <footer className="mt-5 border-t border-border pt-4">
              <cite className="not-italic">
                <p className="font-display text-sm font-semibold text-ink">
                  {item.author}
                </p>
                {(item.role || item.organization) && (
                  <p className="mt-0.5 font-display text-xs text-muted">
                    {[item.role, item.organization].filter(Boolean).join(" · ")}
                  </p>
                )}
              </cite>
            </footer>
          </li>
        ))}
      </ul>
    </section>
  );
}
