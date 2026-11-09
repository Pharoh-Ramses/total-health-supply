"use client";
import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@ths/backend/api";
import {
  Empty,
  Field,
  LoadMore,
  PageHeader,
  Table,
  inputClass,
  linkClass,
  secondaryButton,
} from "@/components/ui";
import { SyncPanel } from "@/components/sync-panel";
export function InventoryDesk({ skuFilter }: { skuFilter?: string }) {
  const params = useSearchParams();
  const [search, setSearch] = useState(skuFilter ?? "");
  const [searchBy, setSearchBy] = useState<"name" | "sku">(
    skuFilter ? "sku" : "name",
  );
  const low = params.get("view") === "low";
  const deferredSearch = useDeferredValue(search);
  const normal = usePaginatedQuery(
    api.inventory.inventoryPage,
    low ? "skip" : { search: deferredSearch, searchBy, view: "all" },
    { initialNumItems: 50 },
  );
  const lows = usePaginatedQuery(
    api.inventory.lowStockPage,
    low ? {} : "skip",
    { initialNumItems: 50 },
  );
  const { results, status, loadMore } = low ? lows : normal;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        actions={
          <Link className={secondaryButton} href="/receiving">
            Receive a delivery
          </Link>
        }
      >
        Actual warehouse stock. Available stock excludes units reserved for
        orders.
      </PageHeader>
      <SyncPanel source="qbo" />
      <div className="flex flex-wrap gap-4 items-end">
        <Link
          href={low ? "/inventory" : "/inventory?view=low"}
          className={linkClass}
        >
          {low ? "All inventory" : "Low stock"}
        </Link>
        {!low && (
          <>
            <Field label="Search">
              <input
                className={inputClass}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </Field>
            <Field label="Search by">
              <select
                className={inputClass}
                value={searchBy}
                onChange={(e) =>
                  setSearchBy(e.target.value === "sku" ? "sku" : "name")
                }
              >
                <option value="name">Name</option>
                <option value="sku">SKU</option>
              </select>
            </Field>
          </>
        )}
      </div>
      {status === "LoadingFirstPage" ? (
        <Empty>Loading stock…</Empty>
      ) : results.length === 0 ? (
        <Empty>No matching stock.</Empty>
      ) : (
        <Table head={["SKU", "Product", "On hand", "Reserved", "Available"]}>
          {results.map((row) => (
            <tr key={row.skuId} className="border-b border-border">
              <td className="py-3 pr-4">
                <Link href={`/inventory/${row.skuId}`} className={linkClass}>
                  {row.sku}
                </Link>
              </td>
              <td className="pr-4">{row.title}</td>
              <td className="pr-4">{row.onHand}</td>
              <td className="pr-4">{row.reserved}</td>
              <td>{row.available}</td>
            </tr>
          ))}
        </Table>
      )}
      <LoadMore status={status} onMore={() => loadMore(50)} />
    </div>
  );
}
