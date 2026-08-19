import type { ReactNode } from "react";

type CatalogFilterSectionProps = {
  title: string;
  children: ReactNode;
  className?: string;
};

export function CatalogFilterSection({
  title,
  children,
  className = "",
}: CatalogFilterSectionProps) {
  return (
    <section className={className}>
      <h2 className="font-display text-sm font-semibold text-ink">{title}</h2>
      <div className="mt-3 max-h-72 space-y-0.5 overflow-y-auto overscroll-contain pr-1">
        {children}
      </div>
    </section>
  );
}
