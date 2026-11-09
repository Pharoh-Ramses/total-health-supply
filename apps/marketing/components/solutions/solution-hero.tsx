import Image from "next/image";
import { AppAnchor } from "@/components/app-anchor";

import type {
  PracticeSolutionPage,
  SolutionCta,
} from "@/lib/content/practice-solution-types";

type SolutionHeroProps = Pick<
  PracticeSolutionPage,
  | "eyebrow"
  | "headline"
  | "description"
  | "heroImageUrl"
  | "heroImageAlt"
  | "primaryCta"
  | "secondaryCta"
>;

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

function CtaLink({
  cta,
  variant,
}: {
  cta: SolutionCta;
  variant: "primary" | "secondary";
}) {
  const className =
    variant === "primary"
      ? `inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-primary-hover active:scale-[0.98] motion-reduce:transform-none ${focusRing}`
      : `inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg/80 px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface ${focusRing}`;

  return (
    <AppAnchor href={cta.href} className={className}>
      {cta.label}
    </AppAnchor>
  );
}

export function SolutionHero({
  eyebrow,
  headline,
  description,
  heroImageUrl,
  heroImageAlt,
  primaryCta,
  secondaryCta,
}: SolutionHeroProps) {
  const hasCtas = Boolean(primaryCta || secondaryCta);

  return (
    <section
      className="relative overflow-hidden border-b border-border bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_42%,var(--color-bg)_100%)]"
      aria-labelledby="practice-hero-heading"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_at_top,oklch(0.69_0.12_238/0.18),transparent_70%)]"
        aria-hidden
      />
      <div className="relative mx-auto grid w-full max-w-7xl gap-10 px-6 py-14 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-12 lg:py-20">
        <div className="animate-fade-up">
          {eyebrow && (
            <p className="font-display text-sm font-semibold tracking-tight text-primary">
              {eyebrow}
            </p>
          )}
          <h1
            id="practice-hero-heading"
            className="mt-3 max-w-2xl text-balance font-display text-[clamp(2rem,4vw+0.5rem,3rem)] font-semibold leading-tight tracking-[-0.03em] text-ink"
          >
            {headline}
          </h1>
          {description && (
            <p className="mt-5 max-w-2xl text-pretty text-lg text-ink-secondary">
              {description}
            </p>
          )}
          {hasCtas && (
            <div className="mt-7 flex flex-wrap gap-3">
              {primaryCta && <CtaLink cta={primaryCta} variant="primary" />}
              {secondaryCta && (
                <CtaLink cta={secondaryCta} variant="secondary" />
              )}
            </div>
          )}
        </div>

        {heroImageUrl ? (
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-surface animate-fade-up [animation-delay:120ms]">
            <Image
              src={heroImageUrl}
              alt={heroImageAlt ?? headline}
              fill
              sizes="(max-width: 1024px) 100vw, 520px"
              className="object-cover transition-transform duration-700 ease-[var(--ease-out)] hover:scale-[1.03] motion-reduce:transition-none motion-reduce:hover:scale-100"
              priority
            />
          </div>
        ) : (
          <div
            className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-[radial-gradient(circle_at_30%_20%,oklch(0.69_0.12_238/0.18),transparent_55%),linear-gradient(160deg,var(--color-surface),var(--color-primary-subtle))] animate-fade-up [animation-delay:120ms]"
            aria-hidden
          />
        )}
      </div>
    </section>
  );
}
