export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ??
    10 * power;
  const whole = step >= 1 ? step : 1;
  const top = Math.ceil(max / whole) * whole;
  return Array.from(
    { length: Math.round(top / whole) + 1 },
    (_, i) => i * whole,
  );
}

export function axisNumber(value: number, prefix = ""): string {
  if (Math.abs(value) < 10_000)
    return `${prefix}${value.toLocaleString("en-US")}`;
  return `${prefix}${value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 })}`;
}

export type StockPoint = {
  at: number;
  delta: number;
  onHandBefore: number;
  onHandAfter: number;
};

export type StockStep<P extends StockPoint> = {
  at: number;
  value: number;
  point: P;
};

/**
 * The on-hand level as steps, oldest first. Each step is the level a movement
 * left behind; the line starts at the level before the oldest movement and
 * runs flat to `now`.
 */
export function stockSteps<P extends StockPoint>(newestFirst: P[]) {
  const steps: StockStep<P>[] = [...newestFirst]
    .reverse()
    .map((point) => ({ at: point.at, value: point.onHandAfter, point }));
  const first = steps[0];
  const values = [
    first ? first.point.onHandBefore : 0,
    ...steps.map((s) => s.value),
  ];
  return {
    steps,
    start: first ? first.point.onHandBefore : null,
    min: Math.min(0, ...values),
    max: Math.max(...values),
  };
}

export function stepAt<S extends { at: number }>(
  steps: S[],
  at: number,
): S | null {
  let found: S | null = null;
  for (const step of steps) {
    if (step.at > at) break;
    found = step;
  }
  return found;
}

export function monthTicks(from: number, to: number, most: number): number[] {
  const start = new Date(from);
  const months: number[] = [];
  for (
    let cursor = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1);
    cursor <= to;
    cursor = Date.UTC(
      new Date(cursor).getUTCFullYear(),
      new Date(cursor).getUTCMonth() + 1,
      1,
    )
  )
    months.push(cursor);
  const every = Math.max(1, Math.ceil(months.length / Math.max(1, most)));
  return months.filter((_, index) => index % every === 0);
}
