"use client";

import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { api } from "@ths/backend/api";
import {
  Empty,
  Field,
  LoadMore,
  NoticeLine,
  PageHeader,
  Table,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { SyncPanel } from "@/components/sync-panel";
import { useCommand } from "@/components/use-command";

type View = "active" | "draft" | "archived" | "all";
export default function ProductsPage() {
  const [search, setSearch] = useState("");
  const [searchBy, setSearchBy] = useState<"name" | "sku">("name");
  const [view, setView] = useState<View>("active");
  const [creating, setCreating] = useState(false);
  const command = useCommand();
  const { results, status, loadMore } = usePaginatedQuery(
    api.skus.productsPage,
    { search: useDeferredValue(search), searchBy, view },
    { initialNumItems: 50 },
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        actions={
          <>
            <Link className={secondaryButton} href="/products/import">
              Import catalog
            </Link>
            <button
              className={primaryButton}
              onClick={() => setCreating(!creating)}
            >
              Add product
            </button>
          </>
        }
      >
        Manage the products and listings on the Total Health Supply website.
      </PageHeader>
      <SyncPanel source="woo" />
      <NoticeLine notice={command.notice} />
      {creating && (
        <form
          className="grid gap-4 rounded-lg border border-border p-5 sm:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const result = await command.run(
              "product.create",
              {
                sku: String(data.get("sku")),
                title: String(data.get("title")),
                distributionClass: "unclassified",
                changes: { status: "draft" },
              },
              () =>
                "Created as an unpublished draft. Open the product to add its details.",
            );
            if (result.ok) {
              form.reset();
              setCreating(false);
              setView("draft");
            }
          }}
        >
          <Field label="SKU">
            <input className={inputClass} name="sku" required />
          </Field>
          <Field label="Product name">
            <input className={inputClass} name="title" required />
          </Field>
          <button className={primaryButton} disabled={command.busy}>
            Create draft
          </button>
        </form>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Search">
          <input
            className={inputClass}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchBy === "sku" ? "SKU prefix" : "Product name"}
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
        <Field label="Status">
          <select
            className={inputClass}
            value={view}
            onChange={(e) => {
              const v = e.target.value;
              if (
                v === "all" ||
                v === "active" ||
                v === "draft" ||
                v === "archived"
              )
                setView(v);
            }}
          >
            <option value="all">All products</option>
            <option value="active">Active</option>
            <option value="draft">Drafts</option>
            <option value="archived">Archived</option>
          </select>
        </Field>
      </div>
      {status === "LoadingFirstPage" ? (
        <Empty>Loading products…</Empty>
      ) : results.length === 0 ? (
        <Empty>No products match this search.</Empty>
      ) : (
        <Table head={["Product", "SKU", "Website", "Price", "Free stock"]}>
          {results.map((row) => (
            <tr key={row._id} className="border-b border-border">
              <td className="py-3 pr-4">
                <Link className={linkClass} href={`/products/${row._id}`}>
                  {row.title}
                </Link>
                <span className="block text-xs text-muted">
                  {row.status}
                  {row.notOnWoo ? " · not on WooCommerce" : ""}
                </span>
              </td>
              <td className="pr-4">{row.sku}</td>
              <td className="pr-4">{row.published ? "Published" : "Hidden"}</td>
              <td className="pr-4">{money(row.retailPrice)}</td>
              <td>{row.available}</td>
            </tr>
          ))}
        </Table>
      )}
      <LoadMore status={status} onMore={() => loadMore(50)} />
    </div>
  );
}
