import Link from "next/link";

import type { ProductDetail } from "@/lib/catalog/types";

type ProductFactsProps = {
  brand: ProductDetail["brand"];
  packaging: string | null;
  weight: string | null;
  departments: ProductDetail["categories"];
};

const linkClass =
  "inline-flex min-h-6 items-center text-ink underline decoration-border-strong underline-offset-[3px] transition-colors hover:text-primary hover:decoration-primary";

export function ProductFacts({
  brand,
  packaging,
  weight,
  departments,
}: ProductFactsProps) {
  if (!brand && !packaging && !weight && departments.length === 0) return null;

  return (
    <dl className="mt-6 space-y-2.5 border-t border-border pt-5 font-display text-sm">
      {brand ? (
        <FactRow term="Brand">
          <Link
            href={`/products?brand=${encodeURIComponent(brand._id)}`}
            className={linkClass}
          >
            {brand.title}
          </Link>
        </FactRow>
      ) : null}
      {packaging ? <FactRow term="Packaging">{packaging}</FactRow> : null}
      {weight ? <FactRow term="Weight">{weight}</FactRow> : null}
      {departments.length > 0 ? (
        <FactRow term={departments.length === 1 ? "Department" : "Departments"}>
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {departments.map((department) => (
              <li key={department._id}>
                <Link
                  href={`/categories/${department.slug}`}
                  className={linkClass}
                >
                  {department.title}
                </Link>
              </li>
            ))}
          </ul>
        </FactRow>
      ) : null}
    </dl>
  );
}

function FactRow({
  term,
  children,
}: {
  term: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-3">
      <dt className="text-muted">{term}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}
