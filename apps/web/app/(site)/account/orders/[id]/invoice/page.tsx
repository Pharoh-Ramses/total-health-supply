import { notFound } from "next/navigation";
import Link from "next/link";
import { getAccountOrder } from "@/lib/commerce/account";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { PrintInvoice } from "@/components/account/print-invoice";
import { BankTransfer, formatDueDay } from "@/components/checkout/bank-transfer";
export default async function InvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await getCustomerSession();
  const order = await getAccountOrder(id);
  if (!order) notFound();
  const money = (amount: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: order.currency,
    }).format(amount);
  return (
    <div className="invoice-page mx-auto w-full min-w-0 max-w-4xl px-4 py-10 text-ink [overflow-wrap:anywhere] sm:px-6">
      <style>{`@page { size: letter; margin: 0.65in; } @media print { body { background: white !important; color: black !important; } body:has(.invoice-page) header, body:has(.invoice-page) footer, body:has(.invoice-page) [data-site-chrome] { display: none !important; } .invoice-page { max-width: none; padding: 0; color: black; } .invoice-page tr { break-inside: avoid; } }`}</style>
      <div className="mb-8 flex items-center justify-between gap-4 print:hidden">
        <Link className="text-primary" href={`/account/orders/${id}`}>
          ← Back to order
        </Link>
        <PrintInvoice />
      </div>
      <div className="flex flex-wrap justify-between gap-6 border-b border-border pb-8">
        <div>
          <p className="font-display text-xl font-semibold">
            Total Health Supply
          </p>
          <p className="mt-2 text-sm">
            {order.client?.name ??
              (order.billing.company ||
                `${order.billing.firstName} ${order.billing.lastName}`.trim())}
          </p>
        </div>
        <div>
          <h1 className="font-display text-3xl font-semibold">Invoice</h1>
          <p className="mt-2 font-semibold">{order.invoice.number}</p>
          <p className="mt-1 text-sm">
            {new Date(
              order.invoice.issuedAt ?? order.createdAt,
            ).toLocaleDateString("en-US")}
          </p>
        </div>
      </div>
      <dl className="my-7 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Order</dt>
          <dd>{order.orderNumber}</dd>
        </div>
        <div>
          <dt className="text-muted">Payment status</dt>
          <dd>
            {order.paid
              ? "Paid"
              : order.paymentTerms
                ? order.paymentTerms.pastDue
                  ? `Past due — was due ${formatDueDay(order.paymentTerms.dueDay)} (Net ${order.paymentTerms.netDays})`
                  : `Unpaid — due ${formatDueDay(order.paymentTerms.dueDay)} (Net ${order.paymentTerms.netDays})`
                : order.bankTransfer
                  ? "Awaiting bank transfer, due on receipt"
                  : `Order status: ${order.status}`}
          </dd>
        </div>
      </dl>
      <div className="mb-8 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        {[
          { label: "Bill to", address: order.billing },
          { label: "Ship to", address: order.shipping },
        ].map(({ label, address }) => (
          <section key={label}>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide">
              {label}
            </h2>
            <address className="text-sm not-italic">
              {address.firstName} {address.lastName}
              <br />
              {address.company && (
                <>
                  {address.company}
                  <br />
                </>
              )}
              {address.address1}
              <br />
              {address.address2 && (
                <>
                  {address.address2}
                  <br />
                </>
              )}
              {address.city}, {address.state} {address.postcode}
              <br />
              {address.country}
            </address>
          </section>
        ))}
      </div>
      <table className="w-full text-left text-sm">
        <thead className="border-y border-border">
          <tr>
            <th className="py-3">Item</th>
            <th className="px-2 py-3 text-right">Qty</th>
            <th className="px-2 py-3 text-right">Unit price</th>
            <th className="py-3 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {order.lineItems.map((line, index) => (
            <tr className="border-b border-border" key={`${line.sku}:${index}`}>
              <td className="py-4">
                {line.title}
                <p className="text-xs text-muted">{line.sku}</p>
              </td>
              <td className="px-2 text-right">{line.quantity}</td>
              <td className="px-2 text-right">{money(line.unitPrice)}</td>
              <td className="text-right">{money(line.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-6 text-right text-xl font-semibold">
        Order total {money(order.total)}
      </p>
      <p className="mt-6 text-xs text-muted">
        Order total includes any shipping and tax charged at checkout.
        {order.paymentMethodTitle
          ? ` Payment method: ${order.paymentMethodTitle}.`
          : ""}
      </p>
      {order.bankTransfer && !order.paid ? (
        <section className="mt-8 break-inside-avoid rounded-lg border border-border p-5">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide">
            How to pay
          </h2>
          <BankTransfer
            invoiceNumber={order.invoice.number}
            instructions={order.bankTransfer.instructions}
            paymentTerms={order.paymentTerms}
          />
        </section>
      ) : null}
      <p className="mt-12 border-t border-border pt-5 text-sm">
        Thank you for ordering from Total Health Supply.
      </p>
    </div>
  );
}
