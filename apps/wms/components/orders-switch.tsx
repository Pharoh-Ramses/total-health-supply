import Link from "next/link";

const VIEWS = [
  { id: "fulfillment", href: "/orders", label: "Fulfillment" },
  { id: "woocommerce", href: "/orders/woocommerce", label: "WooCommerce" },
] as const;

export function OrdersSwitch({
  current,
}: {
  current: (typeof VIEWS)[number]["id"];
}) {
  return (
    <nav
      aria-label="Order lists"
      className="inline-flex self-start rounded-md bg-surface p-1"
    >
      {VIEWS.map((view) => (
        <Link
          key={view.id}
          href={view.href}
          aria-current={view.id === current ? "page" : undefined}
          className={[
            "rounded-sm px-3 py-1.5 font-display text-sm font-medium",
            view.id === current
              ? "bg-bg text-ink shadow-[0_1px_2px_oklch(0.22_0.025_230/0.08)]"
              : "text-ink-secondary hover:text-ink",
          ].join(" ")}
        >
          {view.label}
        </Link>
      ))}
    </nav>
  );
}
