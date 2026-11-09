import { buildCatalog, compareInventory, type ComparisonRow, type NotCompared } from "./comparison";
import type { LevelRow, QboEnvironment, QboItem, QboSource, ReadPage, ReadSource, ReadStarted, ReadStop, SkuRow } from "./protocol";

export type CollectStop =
  | ReadStop
  | { kind: "unexpected_page"; source: ReadSource; page: number }
  | { kind: "duplicate_id"; source: "skus" | "qbo"; id: string }
  | { kind: "count_mismatch"; expected: number; seen: number };

export type CompleteReport = {
  environment: QboEnvironment;
  realmId: string;
  companyName: string | null;
  startedAt: number;
  finishedAt: number;
  qboSource: QboSource;
  qbo: { items: number; pages: number; countAtStart: number; countAtEnd: number };
  wms: {
    skus: number;
    levels: number;
    pages: number;
    levelsAtQboLocation: number;
    levelsAtMissingLocation: number;
    orphanLevels: number;
  };
  notCompared: NotCompared;
  rows: ComparisonRow[];
};

export type ReadProgress = { levels: number; skus: number; qbo: number; qboExpected: number };

export type Fetched<Failure> = { kind: "page"; page: ReadPage } | { kind: "failed"; failure: Failure };

export type Collected<Failure> =
  | { kind: "complete"; report: CompleteReport }
  | { kind: "stopped"; stop: CollectStop }
  | { kind: "failed"; failure: Failure };

type Halt<Failure> = Exclude<Collected<Failure>, { kind: "complete" }>;

const RETRY_DELAYS_MS = [1_000, 3_000];

export async function collectInventory<Failure>(
  start: ReadStarted,
  fetchPage: (cursor: string) => Promise<Fetched<Failure>>,
  options: {
    now?: () => number;
    wait?: (ms: number) => Promise<void>;
    onProgress?: (progress: ReadProgress) => void;
  } = {},
): Promise<Collected<Failure>> {
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const levels: LevelRow[] = [];
  const skus: SkuRow[] = [];
  const items: QboItem[] = [];
  const skuIds = new Set<string>();
  const itemIds = new Set<string>();
  const pages: Record<ReadSource, number> = { levels: 0, skus: 0, qbo: 0 };
  const state: { halt: Halt<Failure> | null; countAtEnd: number | null } = { halt: null, countAtEnd: null };
  const stop = (value: CollectStop) => {
    state.halt ??= { kind: "stopped", stop: value };
  };

  const accept = (page: Exclude<ReadPage, { kind: "stopped" }>): string | null => {
    switch (page.kind) {
      case "levels":
        levels.push(...page.rows);
        return page.next;
      case "skus":
        for (const row of page.rows) {
          if (skuIds.has(row.id)) {
            stop({ kind: "duplicate_id", source: "skus", id: row.id });
            return null;
          }
          skuIds.add(row.id);
          skus.push(row);
        }
        return page.next;
      case "qbo":
      case "qbo_last":
        for (const item of page.items) {
          if (itemIds.has(item.id)) {
            stop({ kind: "duplicate_id", source: "qbo", id: item.id });
            return null;
          }
          itemIds.add(item.id);
          items.push(item);
        }
        if (page.kind === "qbo") return page.next;
        state.countAtEnd = page.countAtEnd;
        return null;
    }
  };

  const drain = async (source: ReadSource) => {
    let cursor: string | null = start.cursors[source];
    while (cursor !== null && state.halt === null) {
      let fetched = await fetchPage(cursor);
      for (const delay of RETRY_DELAYS_MS) {
        if (state.halt !== null || !transient(fetched)) break;
        await wait(delay);
        fetched = await fetchPage(cursor);
      }
      if (state.halt !== null) return;
      if (fetched.kind === "failed") {
        state.halt = { kind: "failed", failure: fetched.failure };
        return;
      }
      const page = fetched.page;
      if (page.kind === "stopped") {
        stop(page.stop);
        return;
      }
      if (SOURCE_OF[page.kind] !== source || page.page !== pages[source]) {
        stop({ kind: "unexpected_page", source, page: pages[source] });
        return;
      }
      pages[source] += 1;
      cursor = accept(page);
      options.onProgress?.({ levels: levels.length, skus: skus.length, qbo: items.length, qboExpected: start.qboCount });
    }
  };

  await Promise.all([drain("levels").then(() => drain("skus")), drain("qbo")]);
  if (state.halt !== null) return state.halt;
  if (state.countAtEnd === null) return { kind: "stopped", stop: { kind: "unexpected_page", source: "qbo", page: pages.qbo } };
  if (state.countAtEnd !== items.length) {
    return { kind: "stopped", stop: { kind: "count_mismatch", expected: state.countAtEnd, seen: items.length } };
  }
  const catalog = buildCatalog(skus, levels);
  const { rows, notCompared } = compareInventory(catalog.skus, items);
  return {
    kind: "complete",
    report: {
      environment: start.environment,
      realmId: start.realmId,
      companyName: start.companyName,
      startedAt: start.startedAt,
      finishedAt: (options.now ?? Date.now)(),
      qboSource: start.qboSource,
      qbo: { items: items.length, pages: pages.qbo, countAtStart: start.qboCount, countAtEnd: state.countAtEnd },
      wms: {
        skus: skus.length,
        levels: levels.length,
        pages: pages.levels + pages.skus,
        levelsAtQboLocation: catalog.levelsAtQboLocation,
        levelsAtMissingLocation: catalog.levelsAtMissingLocation,
        orphanLevels: catalog.orphanLevels,
      },
      notCompared,
      rows,
    },
  };
}

function transient<Failure>(fetched: Fetched<Failure>): boolean {
  if (fetched.kind !== "page" || fetched.page.kind !== "stopped") return false;
  const stop = fetched.page.stop;
  return stop.kind === "busy" || (stop.kind === "provider_failed" && stop.failure === "unavailable");
}

const SOURCE_OF: Record<Exclude<ReadPage, { kind: "stopped" }>["kind"], ReadSource> = {
  levels: "levels",
  skus: "skus",
  qbo: "qbo",
  qbo_last: "qbo",
};
