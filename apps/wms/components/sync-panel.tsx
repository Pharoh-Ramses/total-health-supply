"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import type { ReactNode } from "react";

import { api } from "@ths/backend/api";
import { NoticeLine, secondaryButton, when } from "@/components/ui";
import { useCommand } from "@/components/use-command";

type Source = "woo" | "wooOrders" | "qbo";

const COPY: Record<Source, { name: string; unit: string }> = {
  woo: { name: "WooCommerce catalog", unit: "products" },
  wooOrders: { name: "WooCommerce orders", unit: "orders" },
  qbo: { name: "QuickBooks items", unit: "items" },
};

const WOO_SYNC = {
  woo: { command: "sync.woo", event: "product" },
  wooOrders: { command: "sync.wooOrders", event: "order" },
} as const;

/** Where the last sync stands, and the buttons that start one. Runs also start on a schedule. */
export function SyncPanel({ source }: { source: Source }) {
  const status = useQuery(api.syncs.status, {});
  const command = useCommand();
  const state = status?.[source];
  const running = Boolean(state?.run) && !state?.stale;
  const copy = COPY[source];
  const woo = source === "qbo" ? null : WOO_SYNC[source];

  function started(result: { kind: "started" | "running"; mode: "full" | "changes" }) {
    return result.kind === "running"
      ? "A sync is already running."
      : `Started a ${result.mode === "full" ? "full" : "changes-only"} sync.`;
  }

  let line: ReactNode = "Loading…";
  if (state?.run && state.stale) {
    line = `The sync that started ${when(state.run.startedAt)} stopped responding. Start a new one.`;
  } else if (state?.run) {
    line = `Syncing since ${when(state.run.startedAt)}. ${state.run.processed.toLocaleString()} ${copy.unit} read in ${state.run.pages} pages.`;
  } else if (state?.last?.outcome === "ok") {
    const { finishedAt, mode, processed, created, updated } = state.last;
    line =
      woo
        ? `Last ${mode === "full" ? "full" : "changes-only"} sync ${when(finishedAt)}. ${processed.toLocaleString()} read, ${created.toLocaleString()} new, ${updated.toLocaleString()} changed.`
        : `Last read ${when(finishedAt)}. ${processed.toLocaleString()} items saved.`;
  } else if (state?.last) {
    line = `The last sync failed ${when(state.last.finishedAt)}. ${state.last.message ?? ""}`;
  } else if (state) {
    line = "Not synced yet.";
  }

  return (
    <section className="space-y-2 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold">{copy.name}</h2>
          <p className="font-display text-sm text-ink-secondary" aria-live="polite">
            {line}
          </p>
          {woo && state?.lastEventAt ? (
            <p className="font-display text-xs text-muted">Last {woo.event} change from WooCommerce {when(state.lastEventAt)}.</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {woo ? (
            <>
              <button
                className={secondaryButton}
                disabled={running || command.busy}
                onClick={() => command.run(woo.command, { mode: "changes" }, started)}
              >
                Sync changes
              </button>
              <button
                className={secondaryButton}
                disabled={running || command.busy}
                onClick={() => command.run(woo.command, { mode: "full" }, started)}
              >
                Full sync
              </button>
            </>
          ) : (
            <>
              <Link className={secondaryButton} href="/quickbooks/inventory">
                Compare with warehouse stock
              </Link>
              <button
                className={secondaryButton}
                disabled={running || command.busy}
                onClick={() => command.run("sync.qbo", {}, started)}
              >
                Read QuickBooks now
              </button>
            </>
          )}
        </div>
      </div>
      <NoticeLine notice={command.notice} />
    </section>
  );
}
