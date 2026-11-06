import { AppAnchor } from "@/components/app-anchor";

import { IndustryIcon } from "@/components/home/industry-icons";
import type {
  IndustryIconKey,
  PracticeNavLink,
} from "@/lib/content/homepage-types";

type PracticeNavSectionProps = {
  headline: string;
  links: PracticeNavLink[];
};

const fallbackIcons: IndustryIconKey[] = [
  "medical-group",
  "urgent",
  "surgery",
  "home",
  "nursing",
  "hospice",
];

export function PracticeNavSection({
  headline,
  links,
}: PracticeNavSectionProps) {
  if (links.length === 0) return null;

  return (
    <nav
      id="shop-by-practice"
      className="border-b border-border bg-surface"
      aria-labelledby="practice-nav-heading"
    >
      <div className="mx-auto w-full max-w-7xl px-6 py-12">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="practice-nav-heading"
              className="font-display text-2xl font-semibold text-ink sm:text-3xl"
            >
              {headline}
            </h2>
            <p className="mt-2 max-w-2xl text-pretty text-ink-secondary">
              Jump straight to supplies curated for your care setting.
            </p>
          </div>
          <AppAnchor
            href="/categories"
            className="font-display text-sm font-medium text-primary hover:underline"
          >
            Browse all categories
          </AppAnchor>
        </div>

        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {links.map((link, index) => {
            const iconKey =
              link.iconKey ?? fallbackIcons[index % fallbackIcons.length];

            return (
              <li key={`${link.href}-${link.title}`}>
                <AppAnchor
                  href={link.href}
                  className="group flex items-center gap-4 rounded-xl border border-border bg-bg px-4 py-4 transition-[border-color,background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-border-strong hover:bg-surface-raised active:scale-[0.99] motion-reduce:transform-none"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-primary transition-colors group-hover:bg-primary group-hover:text-bg">
                    <IndustryIcon iconKey={iconKey} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-sm font-semibold text-ink">
                      {link.title}
                    </span>
                    <span className="mt-0.5 block font-display text-xs text-muted transition-colors group-hover:text-primary">
                      View solutions
                    </span>
                  </span>
                  <span
                    className="font-display text-primary opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden
                  >
                    →
                  </span>
                </AppAnchor>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
