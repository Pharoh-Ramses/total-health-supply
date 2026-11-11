import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import type { ReactNode, RefObject } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { Pager, type PagedList } from "@/components/paging";

export type Detail = NonNullable<FunctionReturnType<typeof api.clients.detail>>;
export type TabProps = { data: Detail; top: RefObject<HTMLElement | null> };

export const cell = "py-2.5 pr-4";
const head = "py-2 pr-4 font-medium";
export const quiet = "px-5 pb-5 font-display text-sm text-ink-secondary";
export const PAGE = 25;
/** `?edit=` value that opens the prices tab in edit mode with the open price request's unpriced products ready to fill in. */
export const PRICE_REQUEST_EDIT = "request";

export function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export function TabPager({
  list,
  noun,
  top,
}: {
  list: PagedList<unknown>;
  noun: readonly [one: string, many: string];
  top: RefObject<HTMLElement | null>;
}) {
  return (
    <div className="px-5 pb-4 pt-2 empty:hidden">
      <Pager list={list} noun={noun} top={top} />
    </div>
  );
}

export function Table({
  caption,
  head: columns,
  children,
}: {
  caption: string;
  head: Array<[label: ReactNode, className?: string]>;
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto px-5 pb-2">
      <table className="w-full text-left font-display text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border text-xs text-muted">
          <tr>
            {columns.map(([text, className], index) => (
              <th
                key={index}
                scope="col"
                className={`${head} ${className ?? ""}`}
              >
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function ProductCell({
  skuId,
  sku,
  title,
}: {
  skuId: Id<"skus"> | null;
  sku: string;
  title: string;
}) {
  return (
    <td className={cell}>
      {skuId ? (
        <Link
          href={`/inventory/${skuId}`}
          className="line-clamp-2 text-ink hover:text-primary"
        >
          {title}
        </Link>
      ) : (
        <span className="line-clamp-2 text-ink-secondary">{title}</span>
      )}
      <span className="mt-0.5 block text-xs tabular-nums text-muted">
        {sku || "No SKU"}
      </span>
    </td>
  );
}
