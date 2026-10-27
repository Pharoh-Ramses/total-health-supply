"use client";

import { useMutation } from "convex/react";
import { useState } from "react";

import { api } from "@ths/backend/api";
import {
  CATALOG_CSV_TEMPLATE,
  type CatalogIssue,
  type CatalogRow,
  parseCatalogCsv,
} from "@/lib/catalog-csv";

export default function UploadPage() {
  const upsert = useMutation(api.skus.upsert);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<CatalogRow[]>([]);
  const [issues, setIssues] = useState<CatalogIssue[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [failed, setFailed] = useState<CatalogIssue[]>([]);
  const [saving, setSaving] = useState(false);

  function onFile(file: File | undefined) {
    setResult(null);
    setFailed([]);
    setProgress(null);
    if (!file) {
      setFileName(null);
      setRows([]);
      setIssues([]);
      setFileError(null);
      return;
    }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCatalogCsv(String(reader.result ?? ""));
      if (!parsed.ok) {
        setRows([]);
        setIssues([]);
        setFileError(parsed.message);
        return;
      }
      setFileError(null);
      setRows(parsed.rows);
      setIssues(parsed.issues);
    };
    reader.onerror = () => {
      setRows([]);
      setIssues([]);
      setFileError("Could not read that file.");
    };
    reader.readAsText(file);
  }

  async function onSave() {
    if (rows.length === 0 || saving) return;
    setSaving(true);
    setResult(null);
    setFailed([]);
    const errors: CatalogIssue[] = [];
    let saved = 0;
    try {
      for (const row of rows) {
        setProgress(`Saving ${saved + errors.length + 1} of ${rows.length}`);
        try {
          await upsert({
            sku: row.sku,
            title: row.title,
            ...(row.brand ? { brand: row.brand } : {}),
            distributionClass: row.distributionClass,
            ...(row.qbOnHand !== undefined ? { qbOnHand: row.qbOnHand } : {}),
            ...(row.qboItemId ? { qboItemId: row.qboItemId } : {}),
            ...(row.status ? { status: row.status } : {}),
          });
          saved += 1;
        } catch (error) {
          errors.push({
            line: row.line,
            message: error instanceof Error ? error.message : "Save failed.",
          });
        }
      }
      setFailed(errors);
      setResult(
        errors.length === 0
          ? `Saved ${saved} ${saved === 1 ? "SKU" : "SKUs"}.`
          : `Saved ${saved}. ${errors.length} ${errors.length === 1 ? "row" : "rows"} failed.`,
      );
    } finally {
      setProgress(null);
      setSaving(false);
    }
  }

  function downloadTemplate() {
    const blob = new Blob([CATALOG_CSV_TEMPLATE], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "catalog-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-3xl font-semibold">Upload</h1>
        <p className="mt-3 max-w-[65ch] text-ink-secondary">
          Bring a catalog file into the warehouse. Each valid row creates or updates a SKU.
          A blank QuickBooks on-hand cell keeps the quantity already saved.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-4">
        <label className="block min-w-0 flex-1 font-display text-sm">
          <span className="mb-1 block text-ink-secondary">Catalog file</span>
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={saving}
            className="block w-full rounded-md border border-border bg-bg px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-surface file:px-3 file:py-1.5 file:font-display file:text-sm file:font-medium file:text-ink"
            onChange={(event) => onFile(event.currentTarget.files?.[0])}
          />
        </label>
        <button
          type="button"
          onClick={downloadTemplate}
          className="h-10 rounded-md border border-border bg-bg px-4 font-display text-sm font-medium hover:bg-surface"
        >
          Download template
        </button>
      </div>
      <p className="font-display text-xs text-muted">
        CSV with a header row. Columns: sku, title, brand, class, qbOnHand, qboItemId, status.
        Class is otc, provider_only, or unclassified.
      </p>

      {fileError ? (
        <p role="alert" className="font-display text-sm text-danger">
          {fileError}
        </p>
      ) : null}
      {fileName && !fileError ? (
        <p className="font-display text-sm text-ink-secondary">
          {fileName}: {rows.length} ready
          {issues.length > 0 ? `, ${issues.length} skipped` : ""}.
        </p>
      ) : null}

      {issues.length > 0 ? (
        <IssueList title="Skipped rows" issues={issues} />
      ) : null}

      {rows.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left font-display text-sm tabular-nums">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4 font-medium">Line</th>
                <th className="py-2 pr-4 font-medium">SKU</th>
                <th className="py-2 pr-4 font-medium">Title</th>
                <th className="py-2 pr-4 font-medium">Class</th>
                <th className="py-2 pr-4 font-medium">QB on-hand</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.line}-${row.sku}`} className="border-b border-border">
                  <td className="py-3 pr-4">{row.line}</td>
                  <td className="py-3 pr-4 font-medium">{row.sku}</td>
                  <td className="py-3 pr-4">{row.title}</td>
                  <td className="py-3 pr-4">{row.distributionClass.replaceAll("_", " ")}</td>
                  <td className="py-3 pr-4">{row.qbOnHand ?? "—"}</td>
                  <td className="py-3">{row.status ?? "active"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {rows.length > 0 || saving ? (
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={saving || rows.length === 0}
          onClick={onSave}
          className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:opacity-60"
        >
          {saving ? "Saving…" : `Save ${rows.length} ${rows.length === 1 ? "SKU" : "SKUs"}`}
        </button>
        {progress ? (
          <p role="status" className="font-display text-sm text-ink-secondary">
            {progress}
          </p>
        ) : null}
      </div>
      ) : null}
      {result ? (
        <p role="status" className="font-display text-sm text-ink-secondary">
          {result}
        </p>
      ) : null}
      {failed.length > 0 ? <IssueList title="Rows that did not save" issues={failed} /> : null}
    </div>
  );
}

function IssueList({ title, issues }: { title: string; issues: CatalogIssue[] }) {
  return (
    <section>
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <ul className="mt-3 space-y-2 font-display text-sm">
        {issues.map((issue) => (
          <li key={`${issue.line}-${issue.message}`} className="text-ink-secondary">
            <span className="font-medium text-ink">Line {issue.line}.</span> {issue.message}
          </li>
        ))}
      </ul>
    </section>
  );
}
