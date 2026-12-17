import Link from "next/link";

import { ZoneLink } from "@/components/zone-link";

const link = "font-semibold text-primary underline underline-offset-2";

export function ReturningCustomer() {
  return (
    <section className="mb-5 w-full max-w-[25rem] rounded-xl border border-border bg-bg px-5 py-4 text-sm leading-6 text-ink-secondary">
      <h2 className="font-semibold text-ink">Ordered with us before?</h2>
      <p className="mt-1">
        Use the email on your last receipt, even for a guest order. If this is
        your first visit to the new shop, create a login with that email and
        verify it. Then open <strong>Orders</strong> in your account.
      </p>
      <p className="mt-2">
        Changed your email?{" "}
        <ZoneLink href="/contact" className={link}>Contact customer care</ZoneLink>
        {" "}with your order number.
      </p>
    </section>
  );
}

export function PersonalShoppingLinks() {
  return (
    <div className="flex flex-wrap gap-x-6 text-sm">
      <Link href="/account/orders" className={`inline-flex min-h-11 items-center ${link}`}>
        Find previous orders
      </Link>
      <ZoneLink href="/individual-supplies" className={`inline-flex min-h-11 items-center ${link}`}>
        Individual supplies
      </ZoneLink>
    </div>
  );
}
