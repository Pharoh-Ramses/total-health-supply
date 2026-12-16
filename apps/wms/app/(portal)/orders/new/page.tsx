"use client";

import { api } from "@ths/backend/api";
import { useQuery } from "convex/react";
import { useRef, useState } from "react";

import { SkuPicker, useExactSku, type SkuRow } from "@/components/sku-picker";
import {
  Field,
  NoticeLine,
  PageHeader,
  inputClass,
  linkClass,
  primaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

type OrderLine = { product: SkuRow; quantity: string };

function quantityError(text: string) {
  if (!/^\d+$/.test(text) || Number(text) < 1) {
    return "Use digits only to enter a whole number above zero.";
  }
  return Number.isSafeInteger(Number(text)) ? null : "Quantity is too large.";
}

export default function NewOrder() {
  const command = useCommand();
  const sites = useQuery(api.storefronts.list, {});
  const [lines, setLines] = useState<OrderLine[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const [pendingSearch, setPendingSearch] = useState("");
  const cannotCreate =
    command.busy ||
    pendingSearch.trim() !== "" ||
    lines.length === 0 ||
    lines.some((line) => quantityError(line.quantity));

  function add(product: SkuRow) {
    command.setNotice(null);
    const existing = lines.find((line) => line.product.sku === product.sku);
    if (existing) {
      document.getElementById(`quantity-${existing.product.skuId}`)?.focus();
      return;
    }
    setLines([...lines, { product, quantity: "1" }]);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Manual order">
        For orders entered outside website checkout. New orders are unpaid until
        payment evidence is recorded.
      </PageHeader>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onChange={() => command.setNotice(null)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (cannotCreate) return;
          const f = new FormData(e.currentTarget);
          await command.run(
            "order.createManual",
            {
              storefrontSlug: String(f.get("storefront")),
              externalOrderId: String(f.get("reference")),
              shipToName: String(f.get("name")),
              shipToAddress1: String(f.get("address")),
              shipToCity: String(f.get("city")),
              shipToState: String(f.get("state")),
              shipToPostcode: String(f.get("zip")),
              shipToCountry: String(f.get("country")),
              items: lines.map(({ product, quantity }) => ({
                sku: product.sku,
                quantity: Number(quantity),
              })),
            },
            ({ kind, orderId }) => {
              const href = `/orders/${orderId}`;
              if (kind === "existing") {
                return {
                  text: "An order with this reference already exists. Check its details.",
                  link: { href, label: "Open existing order" },
                };
              }
              return {
                text: "Order saved as unpaid.",
                link: { href, label: "Open created order" },
              };
            },
          );
        }}
      >
        <Field label="Storefront">
          <select
            className={inputClass}
            name="storefront"
            disabled={command.busy}
            required
            defaultValue=""
          >
            <option value="" disabled>
              Select storefront
            </option>
            {sites?.map((s) => (
              <option key={s._id} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {[
          ["reference", "External order reference"],
          ["name", "Ship-to name"],
          ["address", "Street address"],
          ["city", "City"],
          ["state", "State"],
          ["zip", "Postal code"],
          ["country", "Country code"],
        ].map(([name, label]) => (
          <Field key={name} label={label}>
            <input
              name={name}
              disabled={command.busy}
              className={inputClass}
              required
              defaultValue={name === "country" ? "US" : undefined}
            />
          </Field>
        ))}
        <section className="min-w-0 space-y-2 pt-2 font-display text-sm sm:col-span-2">
          <h2 id="products" className="text-lg font-semibold">
            Products
          </h2>
          <div className="rounded-md border border-border">
            <table
              aria-labelledby="products"
              className="w-full table-fixed text-left tabular-nums max-sm:block"
            >
              <thead className="border-b border-border text-xs text-muted max-sm:sr-only">
                <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                  <th scope="col">Product</th>
                  <th scope="col" className="w-28 md:w-40">
                    SKU
                  </th>
                  <th scope="col" className="w-24 text-right">
                    Free stock
                  </th>
                  <th scope="col" className="w-28 text-right">
                    Quantity
                  </th>
                  <th scope="col" className="w-20">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border max-sm:block">
                {lines.map((line) => (
                  <ProductRow
                    key={line.product.sku}
                    line={line}
                    busy={command.busy}
                    saved={command.notice?.tone === "ok"}
                    onChange={(quantity) =>
                      setLines(
                        lines.map((item) =>
                          item === line ? { ...item, quantity } : item,
                        ),
                      )
                    }
                    onRemove={() => {
                      setLines(lines.filter((item) => item !== line));
                      command.setNotice(null);
                      picker.current?.focus();
                    }}
                    onNext={() => picker.current?.focus()}
                  />
                ))}
                <tr className="bg-surface max-sm:block max-sm:rounded-md max-sm:p-3">
                  <td colSpan={2} className="rounded-bl-md max-sm:block sm:p-3">
                    <SkuPicker
                      ref={picker}
                      search={{
                        value: pendingSearch,
                        onChange: setPendingSearch,
                      }}
                      onPick={add}
                      disabled={command.busy}
                    />
                  </td>
                  <td
                    colSpan={3}
                    className="rounded-br-md text-xs text-muted max-sm:mt-2 max-sm:block sm:p-3"
                  >
                    {pendingSearch.trim() ? (
                      <span>
                        Select a match or{" "}
                        <button
                          type="button"
                          className={linkClass}
                          onClick={() => {
                            setPendingSearch("");
                            picker.current?.focus();
                          }}
                        >
                          clear the search
                        </button>
                        .
                      </span>
                    ) : lines.length === 0 ? (
                      "Select at least one product to create the order."
                    ) : (
                      "Press Enter in a quantity field to add another product."
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button
            type="submit"
            className={`${primaryButton} justify-center max-sm:w-full`}
            disabled={cannotCreate}
          >
            Create unpaid order
          </button>
          <NoticeLine notice={command.notice} />
        </div>
      </form>
    </div>
  );
}

function ProductRow({
  line: { product, quantity },
  busy,
  saved,
  onChange,
  onRemove,
  onNext,
}: {
  line: OrderLine;
  busy: boolean;
  saved: boolean;
  onChange: (quantity: string) => void;
  onRemove: () => void;
  onNext: () => void;
}) {
  const { sku, skuId, title, available } = useExactSku(product.sku) ?? product;
  const error = quantityError(quantity);
  const id = `quantity-${skuId}`;
  const short = Number(quantity) - available;
  return (
    <tr className="focus-within:bg-primary-subtle/40 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_6rem_auto] max-sm:items-end max-sm:gap-2 max-sm:p-3 sm:[&>td]:p-3">
      <td className="col-span-3 font-medium wrap-anywhere">
        {title}
        {error ? (
          <p
            id={`${id}-error`}
            role="alert"
            className="mt-1 text-xs text-danger"
          >
            {error}
          </p>
        ) : null}
      </td>
      <td className="col-span-3 text-ink-secondary wrap-anywhere">
        <span className="sm:hidden">SKU </span>
        {sku}
      </td>
      <td className="wrap-anywhere max-sm:self-center sm:text-right">
        <span className="block text-xs text-muted sm:hidden">Free stock</span>
        {available.toLocaleString()}
        {!saved && !busy && !error && short > 0 ? (
          <span className="block text-xs font-medium text-warning-ink">
            Short by {short.toLocaleString()}
          </span>
        ) : null}
      </td>
      <td>
        <label htmlFor={id} className="mb-1 block text-xs text-muted sm:hidden">
          Quantity
        </label>
        <input
          autoFocus
          id={id}
          aria-label={`Quantity for ${sku}`}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          inputMode="numeric"
          autoComplete="off"
          className={`${inputClass} text-right aria-invalid:border-danger`}
          value={quantity}
          disabled={busy}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (!error) onNext();
            }
          }}
        />
      </td>
      <td className="text-right">
        <button
          type="button"
          aria-label={`Remove ${sku}`}
          className="h-11 rounded-sm text-ink-secondary hover:text-danger hover:underline sm:h-10"
          disabled={busy}
          onClick={onRemove}
        >
          Remove
        </button>
      </td>
    </tr>
  );
}
