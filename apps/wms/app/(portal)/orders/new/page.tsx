"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@ths/backend/api";
import { useQuery } from "convex/react";
import {
  Field,
  NoticeLine,
  PageHeader,
  inputClass,
  linkClass,
  primaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
export default function NewOrder() {
  const command = useCommand();
  const sites = useQuery(api.storefronts.list, {});
  const [created, setCreated] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <PageHeader title="Manual order">
        For orders entered outside website checkout. New orders are unpaid until
        payment evidence is recorded.
      </PageHeader>
      <NoticeLine notice={command.notice} />
      {created && (
        <Link href={`/orders/${created}`} className={linkClass}>
          Open created order
        </Link>
      )}
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const lines = String(f.get("lines"))
            .trim()
            .split(/\r?\n/)
            .map((l) => {
              const [sku, quantity] = l.split(",");
              return { sku: sku.trim(), quantity: Number(quantity) };
            });
          const r = await command.run(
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
              items: lines,
            },
            () => "Order saved as unpaid.",
          );
          if (r.ok) setCreated(r.result.orderId);
        }}
      >
        <Field label="Storefront">
          <select
            className={inputClass}
            name="storefront"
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
              className={inputClass}
              required
              defaultValue={name === "country" ? "US" : undefined}
            />
          </Field>
        ))}
        <div className="sm:col-span-2">
          <Field label="Products" hint="One SKU,quantity per line.">
            <textarea
              name="lines"
              className="min-h-28 w-full rounded-md border border-border bg-bg p-3"
              required
            />
          </Field>
        </div>
        <button className={primaryButton} disabled={command.busy}>
          Create unpaid order
        </button>
      </form>
    </div>
  );
}
