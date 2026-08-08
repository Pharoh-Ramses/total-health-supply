import Image from "next/image";
import Link from "next/link";

import type {
  PracticeSolutionPage,
  SolutionCta,
} from "@/lib/payload/practice-solution-types";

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
      ? `inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover ${focusRing}`
      : `inline-flex h-11 items-center justify-center rounded-md border border-border bg-surface px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface-raised ${focusRing}`;

  return (
    <Link href={cta.href} className={className}>
      {cta.label}
    </Link>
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
    <section className="border-b border-border bg-surface/50">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-6 py-14 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-20">
        <div>
          {eyebrow && (
            <p className="font-display text-sm font-medium text-primary">
              {eyebrow}
            </p>
          )}
          <h1 className="mt-3 max-w-2xl text-balance font-display text-[clamp(2rem,4vw+0.5rem,3rem)] font-semibold leading-tight tracking-[-0.03em] text-ink">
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

        {heroImageUrl && (
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-bg">
            <Image
              src={heroImageUrl}
              alt={heroImageAlt ?? headline}
              fill
              sizes="(max-width: 1024px) 100vw, 520px"
              className="object-cover"
              priority
            />
          </div>
        )}
      </div>
    </section>
  );
}
