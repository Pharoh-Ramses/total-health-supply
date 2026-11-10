"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { Segmented } from "@/components/list-controls";
import { MOVEMENT_TYPE, signed, type MovementType } from "@/components/stock";
import { money, when } from "@/components/ui";
import {
  axisNumber,
  monthTicks,
  niceTicks,
  stepAt,
  stockSteps,
} from "@/lib/chart-scale";

const AXIS_TEXT = "fill-muted font-display text-[11px] tabular-nums";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
}

function arrowStep(event: KeyboardEvent, index: number, last: number) {
  const next =
    event.key === "ArrowLeft"
      ? index - 1
      : event.key === "ArrowRight"
        ? index + 1
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? last
            : null;
  if (next === null) return null;
  event.preventDefault();
  return Math.max(0, Math.min(last, next));
}

function Readout({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 w-max max-w-56 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-bg px-3 py-2 font-display text-xs shadow-[var(--shadow-dropdown)]"
      style={{
        left: `clamp(5.5rem, ${x}px, calc(100% - 5.5rem))`,
        top: y - 10,
      }}
    >
      {children}
    </div>
  );
}

type Month = { month: string; units: number; revenue: number; orders: number };
type Measure = "units" | "revenue";

const MEASURES = [
  { id: "units", label: "Units" },
  { id: "revenue", label: "Revenue" },
] as const;

function monthDate(month: string): Date {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 1, 1));
}

function monthName(month: string, style: "short" | "long" = "short"): string {
  return monthDate(month).toLocaleString("en-US", {
    month: style,
    year: "numeric",
    timeZone: "UTC",
  });
}

function measured(measure: Measure, value: number): string {
  return measure === "units"
    ? `${value.toLocaleString()} ${value === 1 ? "unit" : "units"}`
    : money(value);
}

const MONTH_PLOT = 180;
const MONTH_TOP = 22;
const MONTH_AXIS = 34;

export function MonthlySalesChart({ months }: { months: Month[] }) {
  const [measure, setMeasure] = useState<Measure>("units");
  const [active, setActive] = useState<number | null>(null);
  const [ref, width] = useWidth();
  const values = months.map((m) => m[measure]);
  const ticks = niceTicks(Math.max(...values));
  const top = ticks.at(-1) ?? 1;
  const prefix = measure === "revenue" ? "$" : "";
  const gutter =
    Math.max(...ticks.map((t) => axisNumber(t, prefix).length)) * 6.5 + 10;
  const plotWidth = Math.max(0, width - gutter);
  const slot = plotWidth / months.length;
  const bar = Math.max(3, Math.min(24, slot - 4));
  const labelEvery = slot >= 34 ? 1 : slot >= 16 ? 3 : 6;
  const y = (value: number) =>
    MONTH_TOP + MONTH_PLOT - (value / top) * MONTH_PLOT;
  const peak = values.indexOf(Math.max(...values));
  const first = months[0];
  const last = months.at(-1);
  const total = values.reduce((sum, v) => sum + v, 0);
  const summary =
    first && last
      ? `${measure === "units" ? "Units sold" : "Revenue"} per month, ${monthName(first.month)} to ${monthName(last.month)}. ${measured(measure, total)} in total, most in ${monthName(months[peak].month, "long")} with ${measured(measure, values[peak])}.`
      : "";
  const shown = active === null ? null : months[active];

  return (
    <div className="space-y-4">
      <Segmented
        label="Chart measure"
        value={measure}
        options={MEASURES}
        onChange={setMeasure}
      />
      <div
        ref={ref}
        className="relative rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary"
        tabIndex={0}
        aria-label={`${summary} Use the arrow keys to read each month.`}
        onFocus={() => setActive((current) => current ?? months.length - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={(event) => {
          const next = arrowStep(
            event,
            active ?? months.length - 1,
            months.length - 1,
          );
          if (next !== null) setActive(next);
        }}
        onPointerLeave={() => setActive(null)}
      >
        <svg
          width="100%"
          height={MONTH_TOP + MONTH_PLOT + MONTH_AXIS}
          className="block overflow-visible"
          aria-hidden="true"
        >
          {width > 0 ? (
            <>
              {ticks.map((tick) => (
                <g key={tick}>
                  <line
                    x1={gutter}
                    x2={width}
                    y1={y(tick) + 0.5}
                    y2={y(tick) + 0.5}
                    className="stroke-border"
                  />
                  <text
                    x={gutter - 8}
                    y={y(tick)}
                    dy="0.32em"
                    textAnchor="end"
                    className={AXIS_TEXT}
                  >
                    {axisNumber(tick, prefix)}
                  </text>
                </g>
              ))}
              {months.map((month, index) => {
                const x = gutter + index * slot;
                const value = values[index];
                const height = MONTH_PLOT - (y(value) - MONTH_TOP);
                const date = monthDate(month.month);
                const showLabel =
                  (months.length - 1 - index) % labelEvery === 0;
                const previous = months[index - labelEvery];
                const newYear =
                  !previous ||
                  monthDate(previous.month).getUTCFullYear() !==
                    date.getUTCFullYear();
                return (
                  <g key={month.month}>
                    <rect
                      x={x}
                      y={MONTH_TOP}
                      width={slot}
                      height={MONTH_PLOT}
                      className={
                        active === index
                          ? "fill-surface-raised"
                          : "fill-transparent"
                      }
                      onPointerEnter={() => setActive(index)}
                    />
                    {value > 0 ? (
                      <path
                        d={columnPath(
                          x + (slot - bar) / 2,
                          y(value),
                          bar,
                          height,
                        )}
                        className="pointer-events-none fill-chart"
                      />
                    ) : null}
                    {index === peak && value > 0 ? (
                      <text
                        x={index >= months.length - 2 ? x + slot : x + slot / 2}
                        y={y(value) - 6}
                        textAnchor={
                          index >= months.length - 2 ? "end" : "middle"
                        }
                        className="pointer-events-none fill-ink-secondary font-display text-[11px] font-medium tabular-nums"
                      >
                        {measure === "units"
                          ? value.toLocaleString()
                          : axisNumber(Math.round(value), "$")}
                      </text>
                    ) : null}
                    {showLabel ? (
                      <text
                        x={x + slot / 2}
                        y={MONTH_TOP + MONTH_PLOT + 15}
                        textAnchor="middle"
                        className={AXIS_TEXT}
                      >
                        {date.toLocaleString("en-US", {
                          month: "short",
                          timeZone: "UTC",
                        })}
                        {newYear ? (
                          <tspan x={x + slot / 2} dy="1.25em">
                            {date.getUTCFullYear()}
                          </tspan>
                        ) : null}
                      </text>
                    ) : null}
                  </g>
                );
              })}
              <line
                x1={gutter}
                x2={width}
                y1={MONTH_TOP + MONTH_PLOT + 0.5}
                y2={MONTH_TOP + MONTH_PLOT + 0.5}
                className="stroke-border-strong"
              />
            </>
          ) : null}
        </svg>
        {shown && active !== null && width > 0 ? (
          <Readout
            x={gutter + (active + 0.5) * slot}
            y={Math.min(y(values[active]), MONTH_TOP + MONTH_PLOT - 8)}
          >
            <p className="text-sm font-semibold tabular-nums text-ink">
              {measured(measure, shown[measure])}
            </p>
            <p className="mt-0.5 text-ink-secondary">
              {monthName(shown.month, "long")}
            </p>
            <p className="mt-1 tabular-nums text-muted">
              {measure === "units"
                ? money(shown.revenue)
                : measured("units", shown.units)}{" "}
              · {shown.orders.toLocaleString()}{" "}
              {shown.orders === 1 ? "order" : "orders"}
            </p>
          </Readout>
        ) : null}
      </div>
      <details className="group font-display text-sm">
        <summary className="cursor-pointer text-ink-secondary hover:text-ink">
          Monthly numbers
        </summary>
        <div className="mt-3 max-h-80 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">Sales by month, newest first</caption>
            <thead className="sticky top-0 border-b border-border bg-bg text-xs text-muted">
              <tr>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Month
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Units
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Revenue
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Orders
                </th>
              </tr>
            </thead>
            <tbody>
              {[...months].reverse().map((month) => (
                <tr key={month.month} className="border-b border-border">
                  <th scope="row" className="py-1.5 pr-4 font-normal text-ink">
                    {monthName(month.month)}
                  </th>
                  <td className="py-1.5 pr-4 text-right">
                    {month.units.toLocaleString()}
                  </td>
                  <td className="py-1.5 pr-4 text-right">
                    {money(month.revenue)}
                  </td>
                  <td className="py-1.5 text-right">
                    {month.orders.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

type Timeline = {
  onHand: number;
  end: "start_of_history" | "unsigned_movement" | "limit";
  points: Array<{
    movementId: string;
    at: number;
    type: MovementType;
    delta: number;
    onHandBefore: number;
    onHandAfter: number;
    note: string | null;
  }>;
};

const STOCK_PLOT = 160;
const STOCK_TOP = 12;
const STOCK_AXIS = 36;
const STOCK_END = 40;

function monthLabel(at: number, withYear: boolean): string {
  return new Date(at).toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function StockLevelChart({ timeline }: { timeline: Timeline }) {
  const [now] = useState(() => Date.now());
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const { steps, start, min, max } = stockSteps(timeline.points);
  const first = steps[0];

  if (!first || start === null) {
    return (
      <p className="rounded-md border border-dashed border-border px-4 py-6 text-center font-display text-sm text-ink-secondary">
        {timeline.end === "unsigned_movement"
          ? "No stock line to draw. The recorded movements are older than signed changes, so they cannot say how on-hand moved."
          : `No stock movements recorded yet. On hand has been ${timeline.onHand.toLocaleString()} since this SKU was added.`}
      </p>
    );
  }

  const ticks = niceTicks(max);
  const top = ticks.at(-1) ?? 1;
  const bottom = Math.min(0, min);
  const gutter = Math.max(...ticks.map((t) => axisNumber(t).length)) * 6.5 + 10;
  const from = first.at - Math.max(86_400_000, (now - first.at) * 0.02);
  const span = Math.max(1, now - from);
  const plotWidth = Math.max(0, width - gutter - STOCK_END);
  const x = (at: number) => gutter + ((at - from) / span) * plotWidth;
  const y = (value: number) =>
    STOCK_TOP + STOCK_PLOT - ((value - bottom) / (top - bottom)) * STOCK_PLOT;
  let line = `M${x(first.at)},${y(start)}`;
  steps.forEach((step, index) => {
    line += `V${y(step.value)}H${x(steps[index + 1]?.at ?? now)}`;
  });
  const area = `${line}V${y(bottom)}H${x(first.at)}Z`;
  const months = monthTicks(from, now, Math.max(2, Math.floor(plotWidth / 70)));
  const timeTicks =
    months.length >= 2
      ? months.map((at, index) => ({
          at,
          label: monthLabel(
            at,
            index === 0 ||
              new Date(at).getUTCFullYear() !==
                new Date(months[index - 1]).getUTCFullYear(),
          ),
        }))
      : [first.at, now].map((at) => ({
          at,
          label: new Date(at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          }),
        }));
  const shown = active === null ? null : steps[active];
  const typeOf = (type: MovementType) => MOVEMENT_TYPE[type].label;

  function pick(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at =
      from +
      ((event.clientX - box.left - gutter) / Math.max(1, plotWidth)) * span;
    const step = stepAt(steps, at) ?? first;
    setActive(steps.indexOf(step));
  }

  return (
    <div className="space-y-2">
      <div
        ref={ref}
        className="relative rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary"
        tabIndex={0}
        aria-label={`On hand over time, from ${start.toLocaleString()} on ${when(first.at)} to ${timeline.onHand.toLocaleString()} now, across ${steps.length.toLocaleString()} movements. Use the arrow keys to read each movement.`}
        onFocus={() => setActive((current) => current ?? steps.length - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={(event) => {
          const next = arrowStep(
            event,
            active ?? steps.length - 1,
            steps.length - 1,
          );
          if (next !== null) setActive(next);
        }}
        onPointerMove={pick}
        onPointerLeave={() => setActive(null)}
      >
        <svg
          width="100%"
          height={STOCK_TOP + STOCK_PLOT + STOCK_AXIS}
          className="block overflow-visible"
          aria-hidden="true"
        >
          {width > 0 ? (
            <>
              {ticks.map((tick) => (
                <g key={tick}>
                  <line
                    x1={gutter}
                    x2={width - STOCK_END}
                    y1={y(tick) + 0.5}
                    y2={y(tick) + 0.5}
                    className="stroke-border"
                  />
                  <text
                    x={gutter - 8}
                    y={y(tick)}
                    dy="0.32em"
                    textAnchor="end"
                    className={AXIS_TEXT}
                  >
                    {axisNumber(tick)}
                  </text>
                </g>
              ))}
              {timeTicks.map((tick) => (
                <text
                  key={tick.at}
                  x={x(tick.at)}
                  y={STOCK_TOP + STOCK_PLOT + 16}
                  textAnchor="middle"
                  className={AXIS_TEXT}
                >
                  {tick.label}
                </text>
              ))}
              <path d={area} className="fill-chart/10" />
              <path
                d={line}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className="stroke-chart"
              />
              <circle
                cx={x(now)}
                cy={y(timeline.onHand)}
                r={4}
                strokeWidth={2}
                className="fill-chart stroke-bg"
              />
              <text
                x={x(now) + 8}
                y={y(timeline.onHand)}
                dy="0.32em"
                className="fill-ink font-display text-xs font-semibold tabular-nums"
              >
                {timeline.onHand.toLocaleString()}
              </text>
              {shown ? (
                <>
                  <line
                    x1={x(shown.at) + 0.5}
                    x2={x(shown.at) + 0.5}
                    y1={STOCK_TOP}
                    y2={STOCK_TOP + STOCK_PLOT}
                    className="stroke-border-strong"
                  />
                  <circle
                    cx={x(shown.at)}
                    cy={y(shown.value)}
                    r={4}
                    strokeWidth={2}
                    className="fill-chart stroke-bg"
                  />
                </>
              ) : null}
            </>
          ) : null}
        </svg>
        {shown && width > 0 ? (
          <Readout
            x={x(shown.at)}
            y={Math.min(
              y(Math.max(shown.value, shown.point.onHandBefore)),
              STOCK_TOP + STOCK_PLOT - 8,
            )}
          >
            <p className="text-sm font-semibold tabular-nums text-ink">
              {shown.value.toLocaleString()} on hand
            </p>
            <p className="mt-0.5 tabular-nums text-ink-secondary">
              {typeOf(shown.point.type)} {signed(shown.point.delta)}
            </p>
            <p className="mt-1 tabular-nums text-muted">{when(shown.at)}</p>
          </Readout>
        ) : null}
      </div>
      {timeline.end === "start_of_history" ? null : (
        <p className="font-display text-xs text-muted">
          {timeline.end === "limit"
            ? `Shows the latest ${steps.length.toLocaleString()} movements. Older ones are in the history below.`
            : `Starts ${when(first.at)}. Older movements did not record how on-hand changed.`}
        </p>
      )}
    </div>
  );
}
