import Link from "next/link";
import { notFound } from "next/navigation";

import { requireWmsAccess } from "@/lib/require-wms-access";
import { readIntakeReceipt } from "@/lib/read-intake";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ receiptId: string }>;
};

export default async function IntakeReceiptPage({ params }: PageProps) {
  await requireWmsAccess();
  const { receiptId } = await params;
  if (!/^[a-z0-9]+$/.test(receiptId)) notFound();
  const result = await readIntakeReceipt(receiptId);
  if (!result.available) {
    return (
      <p className="font-display text-sm text-ink-secondary">
        Intake recovery is not configured for this server.
      </p>
    );
  }
  if (!result.receipt) notFound();
  const receipt = result.receipt;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/intake" className="font-display text-sm text-primary">
          All website inquiries
        </Link>
        <h1 className="mt-3 font-display text-3xl font-semibold">{receipt.receiptId}</h1>
        <p className="mt-2 text-ink-secondary">
          {receipt.intake.kind} · {receipt.notice}. Provider acceptance is not delivery,
          and this record is not an order or an agreed price.
        </p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Detail label="Recorded" value={new Date(receipt.recordedAt).toISOString()} />
        <Detail label="Notice" value={receipt.notice} />
        {receipt.providerStatus != null ? (
          <Detail label="Provider status" value={String(receipt.providerStatus)} />
        ) : null}
        {receipt.intake.kind === "quote" ? (
          <Detail label="Organization" value={receipt.intake.organization} />
        ) : null}
        <Detail label="Name" value={receipt.intake.name} />
        <Detail label="Email" value={receipt.intake.email} />
        {receipt.intake.phone ? <Detail label="Phone" value={receipt.intake.phone} /> : null}
        {receipt.intake.kind === "contact" && receipt.intake.subject ? (
          <Detail label="Subject" value={receipt.intake.subject} />
        ) : null}
        {receipt.intake.kind === "quote" && receipt.intake.practiceContext ? (
          <Detail label="Practice context" value={receipt.intake.practiceContext} />
        ) : null}
        {receipt.intake.kind === "quote" && receipt.intake.productContext ? (
          <Detail label="Product context" value={receipt.intake.productContext} />
        ) : null}
      </dl>
      {receipt.intake.kind === "quote" ? (
        <ul className="space-y-2">
          {receipt.intake.lines.map((line) => (
            <li key={`${line.label}-${line.quantity}-${line.unit}`} className="font-display text-sm">
              {line.label}: {line.quantity} {line.unit}
            </li>
          ))}
        </ul>
      ) : null}
      {receipt.intake.message ? (
        <p className="max-w-2xl whitespace-pre-wrap text-ink-secondary">{receipt.intake.message}</p>
      ) : null}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-display text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{value}</dd>
    </div>
  );
}
