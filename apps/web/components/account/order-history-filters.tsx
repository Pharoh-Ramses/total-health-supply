import Form from "next/form";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  ORDER_HISTORY_STATUSES,
  type OrderHistoryValues,
} from "@/lib/commerce/order-history";

const label = "mb-1.5 block text-xs font-semibold text-ink-secondary";

export function OrderHistoryFilters({
  values,
  active,
}: {
  values: OrderHistoryValues;
  active: boolean;
}) {
  return (
    // Remount on each applied filter so "Clear" resets the uncontrolled fields.
    <div key={JSON.stringify(values)} className="mb-5">
      <Form
        action="/account/orders"
        role="search"
        aria-label="Search orders"
        className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-bg p-4 sm:grid-cols-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto] lg:items-end"
      >
        <div className="col-span-2 min-w-0 lg:col-span-1">
          <label htmlFor="orders-q" className={label}>
            Search
          </label>
          <Input
            id="orders-q"
            name="q"
            type="search"
            defaultValue={values.q}
            maxLength={100}
            placeholder="Order number, SKU or product"
            autoComplete="off"
          />
        </div>
        <div className="col-span-2 min-w-0 lg:col-span-1">
          <label htmlFor="orders-status" className={label}>
            Status
          </label>
          <Select id="orders-status" name="status" defaultValue={values.status}>
            <option value="">All statuses</option>
            {ORDER_HISTORY_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0">
          <label htmlFor="orders-from" className={label}>
            From
          </label>
          <Input id="orders-from" name="from" type="date" defaultValue={values.from} />
        </div>
        <div className="min-w-0">
          <label htmlFor="orders-to" className={label}>
            To
          </label>
          <Input id="orders-to" name="to" type="date" defaultValue={values.to} />
        </div>
        <div className="col-span-2 flex items-center gap-2 self-end lg:col-span-1">
          <Button type="submit" className="flex-1 lg:flex-none">
            Search
          </Button>
          {active ? (
            <Link
              href="/account/orders"
              className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:underline"
            >
              Clear
            </Link>
          ) : null}
        </div>
      </Form>
    </div>
  );
}
