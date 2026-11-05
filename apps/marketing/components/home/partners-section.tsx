import Image from "next/image";
import { AppAnchor } from "@/components/app-anchor";

import type { Partner } from "@/lib/content/homepage-types";

type PartnersSectionProps = {
  headline: string;
  partners: Partner[];
};

export function PartnersSection({ headline, partners }: PartnersSectionProps) {
  if (partners.length === 0) return null;

  return (
    <section className="border-t border-border bg-surface/50">
      <div className="mx-auto w-full max-w-7xl px-6 py-14">
        <h2 className="text-center font-display text-sm font-medium text-muted">
          {headline}
        </h2>
        <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-12 gap-y-6">
          {partners.map((partner) => {
            const inner = partner.logoUrl ? (
              <Image
                src={partner.logoUrl}
                alt={partner.name}
                width={160}
                height={48}
                className="h-10 w-auto object-contain opacity-70 grayscale transition-all hover:opacity-100 hover:grayscale-0"
              />
            ) : (
              <span className="font-display text-lg font-semibold tracking-tight text-ink-secondary/70 transition-colors hover:text-ink">
                {partner.name}
              </span>
            );

            return (
              <li key={partner.name}>
                {partner.url ? (
                  <AppAnchor
                    href={partner.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center"
                  >
                    {inner}
                  </AppAnchor>
                ) : (
                  inner
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
