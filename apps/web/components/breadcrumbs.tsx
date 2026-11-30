import { ZoneLink } from "@/components/zone-link";

export type BreadcrumbItem = {
  name: string;
  href?: string;
};

type BreadcrumbsProps = {
  items: BreadcrumbItem[];
};

export function Breadcrumbs({ items }: BreadcrumbsProps) {
  if (items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="mb-4 lg:mb-6">
      <ol className="flex flex-wrap items-center gap-y-1 font-display text-sm text-muted">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;

          return (
            <li
              key={`${item.name}-${index}`}
              className="flex min-w-0 max-w-full items-center"
            >
              {item.href && !isLast ? (
                <ZoneLink
                  href={item.href}
                  className="block min-w-0 truncate rounded-sm py-0.5 transition-colors hover:text-primary"
                >
                  {item.name}
                </ZoneLink>
              ) : (
                <span
                  className={
                    isLast
                      ? "block min-w-0 max-w-[60vw] truncate text-ink-secondary sm:max-w-md lg:max-w-xl"
                      : "truncate text-ink-secondary"
                  }
                  aria-current={isLast ? "page" : undefined}
                  title={isLast ? item.name : undefined}
                >
                  {item.name}
                </span>
              )}
              {isLast ? null : (
                <span aria-hidden="true" className="px-2 text-border-strong">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
