import type { StockStatus } from "@/lib/catalog/types";

type BadgeVariant = "default" | "success" | "warning" | "danger" | "neutral";

type BadgeProps = {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
};

const variantClasses: Record<BadgeVariant, string> = {
  default: "bg-primary-subtle text-primary",
  success: "bg-accent-subtle text-success-ink",
  warning: "bg-warning-bg text-warning-ink",
  danger: "bg-danger-subtle text-danger",
  neutral: "bg-surface text-ink-secondary border border-border",
};

export function Badge({
  variant = "default",
  children,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center rounded-sm px-2.5 py-0.5 font-display text-xs font-medium",
        variantClasses[variant],
        className,
      ].join(" ")}
    >
      {children}
    </span>
  );
}

export function StockBadge({ status }: { status: StockStatus }) {
  switch (status) {
    case "instock":
      return <Badge variant="neutral">Available to order</Badge>;
    case "onbackorder":
      return <Badge variant="warning">Backorder</Badge>;
    case "outofstock":
      return <Badge variant="danger">Out of stock</Badge>;
    default:
      return <Badge variant="neutral">Unknown</Badge>;
  }
}
