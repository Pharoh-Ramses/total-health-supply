import { Badge } from "@/components/ui";

export type StockLevel = {
  onHand: number;
  reserved: number;
  available: number;
  low: boolean;
};

const ATTENTION = {
  out: { label: "Out of stock", tone: "critical" },
  held: { label: "All reserved", tone: "caution" },
  low: { label: "Low", tone: "caution" },
} as const;

type Attention = keyof typeof ATTENTION;

export function attention(level: StockLevel): Attention | null {
  if (level.onHand <= 0) return "out";
  if (level.available <= 0) return "held";
  return level.low ? "low" : null;
}

export function StockBadge({ level }: { level: StockLevel }) {
  const state = attention(level);
  if (state === null) return null;
  const { label, tone } = ATTENTION[state];
  return <Badge tone={tone}>{label}</Badge>;
}

export function StockMeter({ level }: { level: StockLevel }) {
  if (level.onHand <= 0) return null;
  const free = Math.min(100, (level.available / level.onHand) * 100);
  return (
    <span
      aria-hidden="true"
      className="flex h-1 w-20 overflow-hidden rounded-full bg-primary/30"
    >
      <span
        className={level.low ? "bg-warning-ink" : "bg-accent"}
        style={{ width: `${free}%` }}
      />
    </span>
  );
}
