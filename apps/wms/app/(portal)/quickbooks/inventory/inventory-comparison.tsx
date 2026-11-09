"use client";

import type { CompleteReport, ReadProgress } from "@ths/backend/qbo-collect";
import type { ComparisonRow } from "@ths/backend/qbo-comparison";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { readInventory, type ReadMode, type ReadOutcome } from "@/lib/inventory-read";
import {
  ROW_GROUPS,
  countGroups,
  csvFileName,
  filterRows,
  notComparedText,
  qboSourceText,
  rowCells,
  stoppedText,
  summaryText,
  toCsv,
  windowText,
  type RowGroup,
} from "@/lib/inventory-report";

const buttonClass =
  "h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButtonClass =
  "h-10 rounded-md border border-border-strong px-4 font-display text-sm font-medium hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50";
const PAGE_SIZE = 200;

type ReadState =
  | { kind: "idle" }
  | { kind: "reading"; mode: ReadMode; progress: ReadProgress | null }
  | { kind: "stopped_by_user"; mode: ReadMode }
  | { kind: "done"; mode: ReadMode; outcome: ReadOutcome };

const count = new Intl.NumberFormat();

const RESULT_TONE: Record<ComparisonRow["kind"], string> = {
  equal: "bg-accent-subtle text-success-ink",
  differs: "bg-warning-bg text-warning-ink",
  unmeasured: "bg-warning-bg text-warning-ink",
  only_wms: "bg-surface-raised text-ink",
  only_qbo: "bg-surface-raised text-ink",
  not_stock: "bg-surface-raised text-ink-secondary",
  ambiguous: "bg-danger-subtle text-danger",
  qbo_no_sku: "bg-danger-subtle text-danger",
};

const READING_TEXT: Record<ReadMode, string> = {
  saved: "Loading the saved QuickBooks read and the current WMS catalog. QuickBooks is not contacted.",
  update: "Reading every QuickBooks item and the WMS catalog. The saved read is replaced only if this update finishes.",
};

async function load(mode: ReadMode, current: AbortController, setState: (state: ReadState) => void) {
  const outcome = await readInventory(mode, current.signal, (progress) => {
    if (!current.signal.aborted) setState({ kind: "reading", mode, progress });
  });
  if (current.signal.aborted || (outcome.kind === "failed" && outcome.failure.kind === "aborted")) return;
  setState({ kind: "done", mode, outcome });
}

export function InventoryComparison({
  ready,
  connection,
  sandbox,
  unavailableReason,
}: {
  ready: boolean;
  connection: string;
  sandbox: boolean;
  unavailableReason: string | null;
}) {
  const [state, setState] = useState<ReadState>(() =>
    ready ? { kind: "reading", mode: "saved", progress: null } : { kind: "idle" },
  );
  const controller = useRef<AbortController | null>(null);
  const reading = state.kind === "reading";

  useEffect(() => {
    if (!ready) return;
    const current = new AbortController();
    controller.current = current;
    void load("saved", current, setState);
    return () => current.abort();
  }, [ready]);

  function update() {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setState({ kind: "reading", mode: "update", progress: null });
    void load("update", current, setState);
  }

  function stop() {
    if (state.kind !== "reading") return;
    controller.current?.abort();
    setState({ kind: "stopped_by_user", mode: state.mode });
  }

  return (
    <div className="space-y-6">
      <section className="max-w-2xl rounded-lg border border-border p-5" aria-labelledby="inventory-read-heading">
        <h2 id="inventory-read-heading" className="font-display text-lg font-semibold">
          QuickBooks data
        </h2>
        <p className="mt-2 text-sm text-ink-secondary">{connection}</p>
        {sandbox ? (
          <p className="mt-3 rounded-md bg-warning-bg px-3 py-2 text-sm text-warning-ink">
            This is an Intuit sandbox company, not your real books.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3">
          <button className={buttonClass} type="button" onClick={update} disabled={!ready || reading}>
            {reading && state.mode === "update" ? "Updating…" : "Update from QuickBooks"}
          </button>
          {reading ? (
            <button className={secondaryButtonClass} type="button" onClick={stop}>
              Stop
            </button>
          ) : null}
        </div>
        <p className="mt-3 font-display text-sm text-ink-secondary" role="status" aria-live="polite">
          {reading
            ? READING_TEXT[state.mode]
            : ready
              ? "This page compares the saved QuickBooks read with the WMS as it is now. QuickBooks is contacted only when you press Update from QuickBooks."
              : unavailableReason}
        </p>
        {reading ? <Progress mode={state.mode} progress={state.progress} /> : null}
      </section>
      <div aria-busy={reading}>
        <Result state={state} />
      </div>
    </div>
  );
}

function Progress({ mode, progress }: { mode: ReadMode; progress: ReadProgress | null }) {
  if (progress === null) {
    return (
      <p className="mt-2 font-display text-sm text-ink-secondary">
        {mode === "saved" ? "Opening the saved read…" : "Counting QuickBooks items…"}
      </p>
    );
  }
  const share = progress.qboExpected === 0 ? 1 : Math.min(1, progress.qbo / progress.qboExpected);
  return (
    <div className="mt-2 space-y-2 font-display text-sm text-ink-secondary">
      <p>
        {mode === "saved"
          ? `QuickBooks: ${count.format(progress.qbo)} of ${count.format(progress.qboExpected)} saved items.`
          : `QuickBooks: ${count.format(progress.qbo)} of ${count.format(progress.qboExpected)} items counted at the start.`}
      </p>
      <div className="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-surface-raised" aria-hidden="true">
        <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
      <p>
        WMS: {count.format(progress.skus)} SKUs and {count.format(progress.levels)} stock rows so far.
      </p>
      <p className="text-muted">Nothing is shown until every page of both systems has arrived.</p>
    </div>
  );
}

function Result({ state }: { state: ReadState }) {
  if (state.kind === "idle" || state.kind === "reading") return null;
  if (state.kind === "stopped_by_user") {
    return (
      <Notice>
        {state.mode === "update"
          ? "The update was stopped. Nothing was saved, and the saved read is unchanged."
          : "Loading was stopped. Nothing is shown, because part of the data was not read."}
      </Notice>
    );
  }
  const outcome = state.outcome;
  if (outcome.kind === "complete") return <Report key={outcome.report.finishedAt} report={outcome.report} />;
  const unchanged = state.mode === "update" ? " The saved read was not replaced." : "";
  if (outcome.kind === "stopped") {
    const savedNote = outcome.stop.kind === "save_refused" ? "" : unchanged;
    return <Notice>{`${stoppedText(outcome.stop)}${savedNote}`}</Notice>;
  }
  if (outcome.failure.kind === "aborted") return null;
  if (outcome.failure.kind === "blocked") {
    return (
      <ul className="max-w-2xl space-y-2 rounded-lg border border-border bg-surface p-4 text-sm" role="alert">
        {outcome.failure.problems.map((problem) => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
    );
  }
  const status = outcome.failure.status === null ? "no answer" : `HTTP ${outcome.failure.status}`;
  return (
    <Notice>
      {`The WMS did not return a page of the read (${status}). Nothing is shown.${unchanged} Reload this page to try again.`}
    </Notice>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-2xl rounded-lg border border-border bg-surface p-4 text-sm" role="alert">
      {children}
    </p>
  );
}

function Report({ report }: { report: CompleteReport }) {
  const [group, setGroup] = useState<RowGroup>("attention");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const counts = useMemo(() => countGroups(report.rows), [report.rows]);
  const deferredSearch = useDeferredValue(search);
  const filtered = useMemo(() => filterRows(report.rows, group, deferredSearch), [report.rows, group, deferredSearch]);
  const shown = filtered.slice(0, limit);
  const groupLabel = ROW_GROUPS.find((entry) => entry.id === group)?.label ?? "";
  const notes = [
    notComparedText(report.notCompared),
    report.wms.levelsAtQboLocation > 0
      ? `${count.format(report.wms.levelsAtQboLocation)} stock rows at the QuickBooks location were left out of actual on-hand.`
      : null,
    report.wms.levelsAtMissingLocation > 0
      ? `${count.format(report.wms.levelsAtMissingLocation)} stock rows point at a location that no longer exists. Their SKUs show actual on-hand as unknown.`
      : null,
    report.wms.orphanLevels > 0
      ? `${count.format(report.wms.orphanLevels)} stock rows point at a SKU that was not in the catalog read and were left out.`
      : null,
  ].filter((note) => note !== null);

  function download() {
    const blob = new Blob([toCsv(filtered)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFileName(report);
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-5" aria-labelledby="inventory-report-heading">
      <div className="rounded-lg border border-border p-5">
        <h2 id="inventory-report-heading" className="font-display text-lg font-semibold">
          {report.companyName ?? "Company name not confirmed"}
        </h2>
        <dl className="mt-3 grid gap-x-6 gap-y-3 font-display text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Fact label="Environment" value={report.environment === "sandbox" ? "Sandbox (test company)" : "Production"} />
          <Fact label="Realm" value={report.realmId} />
          <Fact label="QuickBooks data" value={qboSourceText(report)} />
          <Fact
            label="Read in full"
            value={`${count.format(report.qbo.items)} QuickBooks items, ${count.format(report.wms.skus)} WMS SKUs, ${count.format(report.wms.levels)} stock rows`}
          />
        </dl>
        <p className="mt-3 text-sm text-ink-secondary">{summaryText(report)}</p>
        <p className="mt-2 text-sm text-ink-secondary">{windowText(report)}</p>
        {notes.length > 0 ? (
          <ul className="mt-3 space-y-1 text-sm text-ink-secondary">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        ) : null}
      </div>

      <div role="group" aria-label="Show rows" className="flex flex-wrap gap-2">
        {ROW_GROUPS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={entry.id === group}
            onClick={() => {
              setGroup(entry.id);
              setLimit(PAGE_SIZE);
            }}
            className={[
              "h-9 rounded-md border px-3 font-display text-sm",
              entry.id === group ? "border-primary bg-primary-subtle text-ink" : "border-border text-ink-secondary hover:border-border-strong",
            ].join(" ")}
          >
            {entry.label} <span className="tabular-nums text-muted">{count.format(counts.get(entry.id) ?? 0)}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-0 flex-1 sm:max-w-md">
          <span className="font-display text-sm text-muted">Search SKU, title, or QuickBooks item</span>
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setLimit(PAGE_SIZE);
            }}
            className="mt-1 h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm"
          />
        </label>
        <button type="button" onClick={download} disabled={filtered.length === 0} className={secondaryButtonClass}>
          Download all {count.format(filtered.length)} rows as CSV
        </button>
      </div>

      <p className="font-display text-sm text-muted" aria-live="polite">
        Showing {count.format(shown.length)} of {count.format(filtered.length)} rows in {groupLabel}.
      </p>

      <div className="overflow-x-auto">
        <table className="w-full text-left font-display text-sm tabular-nums">
          <caption className="sr-only">QuickBooks inventory comparison, {groupLabel} rows</caption>
          <thead className="border-b border-border text-muted">
            <tr>
              <th scope="col" className="py-2 pr-4 font-medium">Result</th>
              <th scope="col" className="py-2 pr-4 font-medium">SKU</th>
              <th scope="col" className="py-2 pr-4 font-medium">Title</th>
              <th scope="col" className="py-2 pr-4 font-medium">Actual on-hand</th>
              <th scope="col" className="py-2 pr-4 font-medium">QuickBooks item</th>
              <th scope="col" className="py-2 pr-4 font-medium">QuickBooks on-hand</th>
              <th scope="col" className="py-2 pr-4 font-medium">Difference</th>
              <th scope="col" className="py-2 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <Row key={`${index}-${row.kind}`} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length > shown.length ? (
        <button type="button" onClick={() => setLimit((value) => value + PAGE_SIZE)} className={secondaryButtonClass}>
          Show {Math.min(PAGE_SIZE, filtered.length - shown.length)} more
        </button>
      ) : null}
    </section>
  );
}

function Row({ row }: { row: ComparisonRow }) {
  const cells = rowCells(row);
  return (
    <tr className="border-b border-border align-top">
      <td className="py-3 pr-4">
        <span className={`inline-block whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-medium ${RESULT_TONE[row.kind]}`}>
          {cells.result}
        </span>
      </td>
      <td className="py-3 pr-4 font-medium">{cells.sku}</td>
      <td className="py-3 pr-4">{cells.title}</td>
      <td className="py-3 pr-4">{cells.actualOnHand}</td>
      <td className="py-3 pr-4">{cells.qboItem}</td>
      <td className="py-3 pr-4">{cells.qboOnHand}</td>
      <td className="py-3 pr-4">{cells.difference}</td>
      <td className="py-3 text-ink-secondary">
        {cells.notes.length > 0 ? (
          <ul className="space-y-1">
            {cells.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        ) : null}
      </td>
    </tr>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="mt-0.5 text-ink">{value}</dd>
    </div>
  );
}
