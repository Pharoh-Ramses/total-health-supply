"use client";

import { api } from "@ths/backend/api";
import { useQuery } from "convex/react";

import {
  Field,
  NoticeLine,
  PageHeader,
  inputClass,
  primaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { parseOrderLines } from "./parse-order-lines";

export default function NewOrder() {
  const command = useCommand();
  const sites = useQuery(api.storefronts.list, {});
  return (
    <div className="space-y-6">
      <PageHeader title="Manual order">
        For orders entered outside website checkout. New orders are unpaid until
        payment evidence is recorded.
      </PageHeader>
      <NoticeLine notice={command.notice} />
      <form
        className="grid gap-4 sm:grid-cols-2"
        onChange={() => command.setNotice(null)}
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const lines = parseOrderLines(String(f.get("lines")));
          if (!lines.ok) {
            command.setNotice({ tone: "error", text: lines.message });
            return;
          }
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
              items: lines.items,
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
        <div className="sm:col-span-2">
          <Field
            label="Products"
            hint="One SKU,quantity per line, like ABC-123,2. Use digits only for quantity."
          >
            <textarea
              name="lines"
              disabled={command.busy}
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
