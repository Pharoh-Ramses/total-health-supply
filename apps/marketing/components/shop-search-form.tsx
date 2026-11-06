import { Input } from "@/components/ui/input";
import { getShopOrigin } from "@/lib/origins";

type ShopSearchFormProps = {
  variant?: "header" | "hero";
};

export function ShopSearchForm({ variant = "header" }: ShopSearchFormProps) {
  return (
    <form
      action={`${getShopOrigin()}/search`}
      method="get"
      role="search"
      className="relative w-full"
    >
      <label htmlFor={`shop-search-${variant}`} className="sr-only">
        Search products by name or SKU
      </label>
      <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <Input
        id={`shop-search-${variant}`}
        type="search"
        name="q"
        autoComplete="off"
        inputSize={variant === "hero" ? "lg" : "md"}
        placeholder={
          variant === "header"
            ? "Search the shop"
            : "Search by product name or SKU"
        }
        className={[
          "pl-10",
          variant === "hero" ? "shadow-[var(--shadow-dropdown)]" : "",
        ].join(" ")}
      />
    </form>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}
