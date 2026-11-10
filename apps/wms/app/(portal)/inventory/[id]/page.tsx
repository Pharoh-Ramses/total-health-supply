"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { ORDER_STATUS } from "@ths/backend/order-status";
import { MonthlySalesChart, StockLevelChart } from "@/components/charts";
import {
  BackLink,
  Card,
  CardNotice,
  PageSkeleton,
  Panel,
} from "@/components/panels";
import { Pager, usePagedQuery } from "@/components/paging";
import { MOVEMENT_TYPE, StockBadge, signed } from "@/components/stock";
import {
  Badge,
  Empty,
  Field,
  ProductStatusBadge,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

type Stock = NonNullable<FunctionReturnType<typeof api.inventory.stockForSku>>;
type Sales = FunctionReturnType<typeof api.skuHistory.sales>;

const PAGE = 25;
const SALE_LABELS = Object.values(ORDER_STATUS)
  .filter((status) => status.sale)
  .map((status) => status.label.toLowerCase());
const saleList = (word: "and" | "or") =>
  `${SALE_LABELS.slice(0, -1).join(", ")}, ${word} ${SALE_LABELS.at(-1)}`;

const head = "py-2 pr-4 font-medium";

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export default function SkuHistoryPage() {
  const { id } = useParams<{ id: Id<"skus"> }>();
  const stock = useQuery(api.inventory.stockForSku, { skuId: id });
  const sales = useQuery(api.skuHistory.sales, { skuId: id });
  if (stock === undefined) return <PageSkeleton label="Loading SKU" />;
  if (!stock)
    return (
      <div className="space-y-3">
        <Empty>This SKU does not exist.</Empty>
        <Link href="/inventory" className={linkClass}>
          Back to inventory
        </Link>
      </div>
    );
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <BackLink href="/inventory">Inventory</BackLink>
          <h1 className="mt-2 max-w-[40ch] font-display text-3xl font-semibold tracking-tight text-balance">
            {stock.title}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm">
            <span className="tabular-nums text-ink-secondary">
              SKU {stock.sku}
            </span>
            <span className="text-border-strong" aria-hidden="true">
              ·
            </span>
            <ProductStatusBadge status={stock.status} />
            <StockBadge level={stock} />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link className={secondaryButton} href={`/products/${id}`}>
            Product page
          </Link>
          <Link className={secondaryButton} href="/receiving">
            Receive a delivery
          </Link>
        </div>
      </header>

      <Figures stock={stock} sales={sales} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <SalesPanel sales={sales} />
          <OrdersPanel skuId={id} />
          <StockPanel skuId={id} />
        </div>
        <aside className="space-y-6" aria-label="Stock actions">
          <CountCard skuId={id} stock={stock} />
        </aside>
      </div>
    </div>
  );
}

function Figure({
  label,
  value,
  quiet,
}: {
  label: string;
  value: ReactNode;
  quiet?: boolean;
}) {
  return (
    <div>
      <dt className="whitespace-nowrap text-xs text-muted">{label}</dt>
      <dd
        className={`mt-0.5 whitespace-nowrap text-lg font-semibold ${quiet ? "text-muted" : "text-ink"}`}
      >
        {value}
      </dd>
    </div>
  );
}

function Figures({ stock, sales }: { stock: Stock; sales: Sales | undefined }) {
  const pending = (
    <span className="inline-block h-5 w-12 animate-pulse rounded-sm bg-surface-raised align-middle" />
  );
  const units = (value: number | undefined) =>
    value === undefined ? pending : value.toLocaleString();
  const life = sales?.lifetime;
  return (
    <div className="grid gap-x-8 gap-y-5 rounded-lg border border-border px-5 py-4 font-display lg:grid-cols-[auto_minmax(0,1fr)]">
      <dl className="grid grid-cols-3 gap-x-6 gap-y-4 lg:border-r lg:border-border lg:pr-8">
        <Figure label="On hand" value={stock.onHand.toLocaleString()} />
        <Figure
          label="Reserved"
          value={stock.reserved.toLocaleString()}
          quiet={stock.reserved === 0}
        />
        <Figure label="Free" value={stock.available.toLocaleString()} />
      </dl>
      <dl
        aria-busy={sales === undefined}
        className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 xl:flex xl:justify-between"
      >
        <Figure label="Sold, 30 days" value={units(sales?.recent.days30)} />
        <Figure label="Sold, 90 days" value={units(sales?.recent.days90)} />
        <Figure label="Sold, 365 days" value={units(sales?.recent.days365)} />
        <Figure label="Sold, all time" value={units(life?.units)} />
        <Figure
          label="Revenue, all time"
          value={life ? money(life.revenue) : pending}
        />
        <Figure label="Orders" value={units(life?.orders)} />
        <Figure
          label="Last sold"
          value={
            life ? (life.lastSoldAt ? day(life.lastSoldAt) : "Never") : pending
          }
          quiet={life?.lastSoldAt === null}
        />
      </dl>
    </div>
  );
}

function SalesPanel({ sales }: { sales: Sales | undefined }) {
  return (
    <Panel
      title="Sales by month"
      description={`The last 24 months. Only ${saleList("and")} orders count as sales.`}
    >
      <div className="px-5 pb-5">
        {sales === undefined ? (
          <div
            className="h-64 animate-pulse rounded-md bg-surface"
            aria-busy="true"
            aria-label="Loading sales"
          />
        ) : sales.lifetime.units === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-8 text-center font-display text-sm text-ink-secondary">
            This SKU has never sold. Orders that carry it show here once they
            are {saleList("or")}.
          </p>
        ) : (
          <>
            <MonthlySalesChart months={sales.monthly} />
            {sales.lifetime.firstSoldAt ? (
              <p className="mt-3 font-display text-xs text-muted">
                First sold {day(sales.lifetime.firstSoldAt)}.
                {sales.truncated
                  ? " Figures read the first 8,000 order lines for this SKU."
                  : ""}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Panel>
  );
}

function OrdersPanel({ skuId }: { skuId: Id<"skus"> }) {
  const orders = usePagedQuery(
    api.skuHistory.ordersPage,
    { skuId },
    { size: PAGE, key: "ordersAfter" },
  );
  const top = useRef<HTMLDivElement>(null);
  const rows = orders.rows;
  const unsold = rows?.some((row) => !row.status.sale) ?? false;
  return (
    <Panel
      title="Orders with this SKU"
      description="Every website order that carried it, newest first, in any status."
    >
      <div className="space-y-3 px-5 pb-5">
        {rows === undefined ? (
          <div
            className="space-y-2"
            aria-busy="true"
            aria-label="Loading orders"
          >
            {Array.from({ length: 5 }, (_, index) => (
              <div
                key={index}
                className="h-9 animate-pulse rounded-sm bg-surface"
              />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-6 text-center font-display text-sm text-ink-secondary">
            {orders.number === 1
              ? "No website order has carried this SKU."
              : "No more orders carried this SKU."}
          </p>
        ) : (
          <>
            <div
              ref={top}
              aria-busy={orders.status === "loading"}
              className={`overflow-x-auto transition-opacity duration-150 ${orders.status === "loading" ? "opacity-60" : ""}`}
            >
              <table className="w-full text-left font-display text-sm">
                <caption className="sr-only">Orders with this SKU</caption>
                <thead className="border-b border-border text-xs text-muted">
                  <tr>
                    <th scope="col" className={head}>
                      Order
                    </th>
                    <th scope="col" className={`${head} hidden md:table-cell`}>
                      Customer
                    </th>
                    <th scope="col" className={`${head} text-right`}>
                      Qty
                    </th>
                    <th
                      scope="col"
                      className={`${head} hidden text-right sm:table-cell`}
                    >
                      Line total
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const counted = row.status.sale;
                    const figure = counted ? "text-ink" : "text-muted";
                    return (
                      <tr
                        key={row.lineId}
                        className="relative border-b border-border hover:bg-surface"
                      >
                        <td className="py-2.5 pr-4">
                          <Link
                            href={`/orders/woocommerce/${row.orderId}`}
                            className="font-medium tabular-nums text-ink after:absolute after:inset-0 hover:text-primary"
                          >
                            #{row.orderNumber}
                          </Link>
                          <span className="block text-xs tabular-nums text-muted">
                            {day(row.orderedAt)}
                          </span>
                          <span className="block max-w-[45vw] truncate text-xs text-ink-secondary md:hidden">
                            {row.customerName}
                          </span>
                        </td>
                        <td className="hidden max-w-64 truncate py-2.5 pr-4 text-ink-secondary md:table-cell">
                          {row.customerName}
                        </td>
                        <td
                          className={`py-2.5 pr-4 text-right font-semibold tabular-nums ${figure}`}
                        >
                          {row.quantity.toLocaleString()}
                        </td>
                        <td
                          className={`hidden whitespace-nowrap py-2.5 pr-4 text-right tabular-nums sm:table-cell ${figure}`}
                        >
                          {money(row.lineTotal)}
                          <span className="block text-xs text-muted">
                            {money(row.unitPrice)} each
                          </span>
                        </td>
                        <td className="py-2.5">
                          <Badge tone={row.status.tone}>
                            {row.status.label}
                          </Badge>
                          {counted ? null : (
                            <span className="mt-0.5 block text-xs text-muted">
                              Not a sale
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {unsold ? (
              <p className="font-display text-xs text-muted">
                Rows marked not a sale are listed for reference and left out of
                the figures above.
              </p>
            ) : null}
          </>
        )}
        <Pager list={orders} noun={["order", "orders"]} top={top} />
      </div>
    </Panel>
  );
}

function StockPanel({ skuId }: { skuId: Id<"skus"> }) {
  const timeline = useQuery(api.skuHistory.stockTimeline, { skuId });
  const movements = usePagedQuery(
    api.inventory.movementsPage,
    { skuId },
    { size: PAGE, key: "movesAfter" },
  );
  const top = useRef<HTMLDivElement>(null);
  const moves = movements.rows;
  return (
    <Panel
      title="Stock history"
      description="Actual on-hand over time, and every movement that changed or claimed it."
    >
      <div className="space-y-6 px-5 pb-5">
        {timeline === undefined ? (
          <div
            className="h-52 animate-pulse rounded-md bg-surface"
            aria-busy="true"
            aria-label="Loading stock history"
          />
        ) : (
          <StockLevelChart timeline={timeline} />
        )}
        {moves === undefined ? null : moves.length === 0 ? (
          movements.number === 1 ? null : (
            <p className="rounded-md border border-dashed border-border px-4 py-6 text-center font-display text-sm text-ink-secondary">
              No more movements.
            </p>
          )
        ) : (
          <div
            ref={top}
            aria-busy={movements.status === "loading"}
            className={`transition-opacity duration-150 ${movements.status === "loading" ? "opacity-60" : ""}`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left font-display text-sm">
                <caption className="sr-only">Movement history</caption>
                <thead className="border-b border-border text-xs text-muted">
                  <tr>
                    <th scope="col" className={head}>
                      When
                    </th>
                    <th scope="col" className={head}>
                      Movement
                    </th>
                    <th
                      scope="col"
                      className={`${head} hidden text-right sm:table-cell`}
                    >
                      Units
                    </th>
                    <th scope="col" className={`${head} text-right`}>
                      On-hand change
                    </th>
                    <th
                      scope="col"
                      className="hidden py-2 font-medium md:table-cell"
                    >
                      Detail
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {moves.map((m) => {
                    const type = MOVEMENT_TYPE[m.type];
                    return (
                      <tr
                        key={m._id}
                        className="border-b border-border align-top"
                      >
                        <td className="py-2.5 pr-4 tabular-nums text-ink-secondary">
                          <span className="whitespace-nowrap">{day(m.at)}</span>
                          <span className="block whitespace-nowrap text-xs text-muted">
                            {new Date(m.at).toLocaleTimeString("en-US", {
                              timeStyle: "short",
                            })}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4">
                          <Badge tone={type.tone}>{type.label}</Badge>
                          <MovementDetail
                            movement={m}
                            className="mt-1 text-xs md:hidden"
                          />
                        </td>
                        <td className="hidden py-2.5 pr-4 text-right tabular-nums text-ink-secondary sm:table-cell">
                          {m.quantity.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-semibold tabular-nums">
                          {m.delta === null ? (
                            <span className="text-xs font-normal text-muted">
                              Not recorded
                            </span>
                          ) : m.delta === 0 ? (
                            <span className="font-normal text-muted">
                              <span aria-hidden="true">0</span>
                              <span className="sr-only">No change</span>
                            </span>
                          ) : (
                            <span className="text-ink">{signed(m.delta)}</span>
                          )}
                        </td>
                        <td className="hidden py-2.5 md:table-cell">
                          <MovementDetail movement={m} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <Pager list={movements} noun={["movement", "movements"]} top={top} />
      </div>
    </Panel>
  );
}

type Movement = FunctionReturnType<
  typeof api.inventory.movementsPage
>["page"][number];

function MovementDetail({
  movement: m,
  className = "",
}: {
  movement: Movement;
  className?: string;
}) {
  if (!m.note && !m.receipt && !m.order) return null;
  return (
    <p className={`text-ink-secondary ${className}`}>
      {m.note}
      {m.receipt ? (
        <>
          {m.note ? " · " : ""}
          <Link className={linkClass} href={`/receiving/${m.receipt._id}`}>
            Receipt {m.receipt.reference}
          </Link>
        </>
      ) : null}
      {m.order ? (
        <>
          {m.note || m.receipt ? " · " : ""}
          <Link className={linkClass} href={`/orders/${m.order._id}`}>
            Order {m.order.externalOrderId}
          </Link>
        </>
      ) : null}
    </p>
  );
}

function CountCard({ skuId, stock }: { skuId: Id<"skus">; stock: Stock }) {
  const command = useCommand();
  return (
    <Card title="Correct a physical count">
      <p className="mb-4 font-display text-sm text-ink-secondary">
        Set on hand to what was counted on the shelf. Reserved stays as it is,
        so the count cannot go below {stock.reserved.toLocaleString()}.
      </p>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const f = new FormData(form);
          const result = await command.run(
            "stock.setCount",
            {
              skuId,
              onHand: Number(f.get("count")),
              reason: String(f.get("reason")),
            },
            () =>
              "Count recorded. QuickBooks follows the configured posting policy.",
          );
          if (result.ok) form.reset();
        }}
      >
        <Field
          label="Counted on hand"
          hint={`Now ${stock.onHand.toLocaleString()}.`}
        >
          <input
            className={`${inputClass} tabular-nums`}
            name="count"
            type="number"
            inputMode="numeric"
            min={stock.reserved}
            step="1"
            required
          />
        </Field>
        <Field label="Reason">
          <input
            className={inputClass}
            name="reason"
            placeholder="Cycle count, damaged case"
            required
          />
        </Field>
        <button
          className={`${primaryButton} w-full justify-center`}
          disabled={command.busy}
        >
          {command.busy ? "Recording…" : "Record count"}
        </button>
      </form>
      <CardNotice notice={command.notice} />
    </Card>
  );
}
