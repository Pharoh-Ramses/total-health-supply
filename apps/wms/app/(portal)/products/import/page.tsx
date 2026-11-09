"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Field,
  NoticeLine,
  PageHeader,
  Table,
  linkClass,
  primaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { parseCatalogCsv, type CatalogParse } from "@/lib/catalog-csv";
export default function ImportPage() {
  const [preview, setPreview] = useState<CatalogParse | null>(null);
  const command = useCommand();
  const rows = preview?.ok ? preview.rows : [];
  const disallowed = rows.some(
    (r) => r.qbOnHand !== undefined || r.status === "archived",
  );
  const invalid = !preview?.ok || preview.issues.length > 0 || disallowed;
  return (
    <div className="space-y-6">
      <PageHeader title="Import catalog">
        Preview up to 200 rows before saving. An invalid row prevents the whole
        batch from saving.
      </PageHeader>
      <p className="text-sm text-ink-secondary">
        CSV columns are sku,title,brand,class,qboItemId,status. Status may be
        active or draft. Blank optional cells preserve existing values. Catalog
        imports never change stock. Use Receiving for deliveries and the product
        page to archive.
      </p>
      <Field label="Catalog CSV">
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) {
              setPreview(parseCatalogCsv(await file.text()));
              command.setNotice(null);
            }
          }}
        />
      </Field>
      <NoticeLine notice={command.notice} />
      {preview && !preview.ok && <p role="alert">{preview.message}</p>}
      {preview?.ok &&
        preview.issues.map((issue, i) => (
          <p role="alert" key={i}>
            Line {issue.line}. {issue.message}
          </p>
        ))}
      {disallowed && (
        <p role="alert">
          Remove QuickBooks stock quantities and archived statuses. These need
          separate stock or archive actions.
        </p>
      )}
      {rows.length > 0 && (
        <>
          <Table head={["SKU", "Name", "Class", "Status"]}>
            {rows.map((r) => (
              <tr key={r.line} className="border-b border-border">
                <td className="py-2 pr-4">{r.sku}</td>
                <td className="pr-4">{r.title}</td>
                <td className="pr-4">{r.distributionClass ?? "Unchanged"}</td>
                <td>{r.status ?? "Unchanged"}</td>
              </tr>
            ))}
          </Table>
          <button
            className={primaryButton}
            disabled={invalid || command.busy}
            onClick={() =>
              command.run(
                "product.import",
                {
                  rows: rows.map((r) => ({
                    line: r.line,
                    sku: r.sku,
                    title: r.title,
                    ...(r.brand ? { brand: r.brand } : {}),
                    ...(r.distributionClass
                      ? { distributionClass: r.distributionClass }
                      : {}),
                    ...(r.qboItemId ? { qboItemId: r.qboItemId } : {}),
                    ...(r.status === "active" || r.status === "draft"
                      ? { status: r.status }
                      : {}),
                  })),
                },
                (r) =>
                  `Saved ${r.created} new products and ${r.updated} updates.`,
              )
            }
          >
            Save {rows.length} catalog rows
          </button>
        </>
      )}
      <p>
        <Link href="/products" className={linkClass}>
          Back to products
        </Link>
      </p>
    </div>
  );
}
