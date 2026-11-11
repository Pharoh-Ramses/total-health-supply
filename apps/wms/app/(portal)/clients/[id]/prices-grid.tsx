"use client";

import Link from "next/link";
import { usePagedRows } from "@/components/paging";
import { Badge, linkClass, money } from "@/components/ui";
import {
  PAGE,
  ProductCell,
  TabPager,
  Table,
  cell,
  day,
  quiet,
  type Detail,
  type TabProps,
} from "./table";

type Price = Detail["prices"][number];

const right = `${cell} text-right tabular-nums`;

const COLUMNS: Array<[label: string, className?: string]> = [
  ["Product"],
  ["Price", "text-right"],
  ["Retail", "hidden text-right sm:table-cell"],
  ["Below retail", "hidden text-right md:table-cell"],
  ["Cost", "text-right"],
  ["Profit", "text-right"],
  ["Source", "hidden md:table-cell"],
];

export function PricesTab({ data, top }: TabProps) {
  const list = usePagedRows(data.prices, { size: PAGE });
  if (data.prices.length === 0)
    return (
      <p className={quiet}>
        This client has paid retail for everything it bought.
      </p>
    );
  return (
    <>
      <Table caption="Negotiated prices" head={COLUMNS}>
        {list.rows?.map((price) => (
          <tr key={price._id} className="border-b border-border">
            <ProductCell
              skuId={price.skuId}
              sku={price.sku}
              title={price.title}
            />
            <td className={right}>
              <PriceText price={price} />
            </td>
            <RetailCells price={price} />
            <td className={`${right} text-ink-secondary`}>
              {money(price.cost)}
            </td>
            <ProfitCell price={price} />
            <SourceCell price={price} />
          </tr>
        ))}
      </Table>
      <TabPager list={list} noun={["price", "prices"]} top={top} />
    </>
  );
}

function PriceText({ price }: { price: Price }) {
  switch (price.terms.kind) {
    case "order_history":
      return (
        <span className="inline-flex items-center gap-2">
          <Badge tone="neutral">Inferred</Badge>
          <span className="italic text-ink-secondary">
            {money(price.unitPrice)}
          </span>
        </span>
      );
    case "staff":
      return (
        <>
          <span className="font-semibold text-ink">
            {money(price.unitPrice)}
          </span>
          <InferredHint price={price} />
        </>
      );
    case "retail":
      return (
        <span className="inline-flex items-center gap-2">
          <Badge tone="info">Retail</Badge>
          <span className="text-ink">{money(price.retailPrice)}</span>
        </span>
      );
  }
}

export function InferredHint({ price }: { price: Price }) {
  if (
    price.terms.kind !== "staff" ||
    !price.inferred ||
    price.inferred.unitPrice === price.unitPrice
  )
    return null;
  return (
    <span className="mt-0.5 block text-xs font-normal text-muted">
      Inferred {money(price.inferred.unitPrice)}
    </span>
  );
}

export function RetailCells({ price }: { price: Price }) {
  return (
    <>
      <td className={`${right} hidden text-ink-secondary sm:table-cell`}>
        {money(price.retailPrice)}
      </td>
      <td className={`${right} hidden text-ink-secondary md:table-cell`}>
        {price.percentBelowRetail === null
          ? "—"
          : `${price.percentBelowRetail.toFixed(1)}%`}
      </td>
    </>
  );
}

export function ProfitCell({ price }: { price: Price }) {
  if (price.profit === null)
    return <td className={`${right} text-muted`}>—</td>;
  return (
    <td
      className={`${right} ${price.profit < 0 ? "text-danger" : "text-ink"}`}
    >
      {money(price.profit)}
      {price.marginPercent !== null ? (
        <span className="mt-0.5 block text-xs text-muted">
          {price.marginPercent.toFixed(1)}% margin
        </span>
      ) : null}
    </td>
  );
}

export function SourceCell({ price }: { price: Price }) {
  const { terms } = price;
  return (
    <td className="hidden whitespace-nowrap py-2.5 pr-4 tabular-nums text-ink-secondary md:table-cell">
      {terms.kind === "order_history" ? (
        <>
          Inferred from{" "}
          <Link
            href={`/orders/woocommerce/${terms.orderId}`}
            className={linkClass}
          >
            {price.orderNumber ? `#${price.orderNumber}` : "an order"}
          </Link>{" "}
          <span className="text-muted">· {day(terms.orderedAt)}</span>
        </>
      ) : terms.kind === "staff" ? (
        <>
          Set by staff <span className="text-muted">· {day(terms.setAt)}</span>
        </>
      ) : (
        <>
          Retail <span className="text-muted">· set by staff</span>
        </>
      )}
    </td>
  );
}
