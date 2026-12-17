import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getShopOrigin } from "@/lib/origins";

type ShopSearchFormProps = {
  variant?: "header" | "hero" | "menu";
};

export function ShopSearchForm({ variant = "header" }: ShopSearchFormProps) {
  const id = `shop-search-${variant}`;
  const size = variant === "hero" ? "lg" : "md";
  const hint = "Enter at least 2 characters of a product name or SKU.";
  return (
    <form
      action={`${getShopOrigin()}/search`}
      method="get"
      role="search"
      className="group grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 text-left"
    >
      <label htmlFor={id} className="sr-only">
        Search products by name or SKU
      </label>
      <Input
        id={id}
        type="search"
        name="q"
        required
        minLength={2}
        pattern={String.raw`.*\S.*\S.*`}
        title={hint}
        aria-describedby={`${id}-hint`}
        enterKeyHint="search"
        autoComplete="off"
        inputSize={size}
        placeholder="Product name or SKU"
        className="w-full min-w-0 user-invalid:border-danger"
      />
      <Button type="submit" size={size}>
        Search
      </Button>
      <p
        id={`${id}-hint`}
        className="col-span-full hidden text-sm text-danger group-has-[:user-invalid]:block"
      >
        {hint}
      </p>
    </form>
  );
}
