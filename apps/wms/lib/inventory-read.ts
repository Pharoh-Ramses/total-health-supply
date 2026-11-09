import { collectInventory, type Collected, type ReadProgress } from "@ths/backend/qbo-collect";
import { conforms, readPageV, readStartV } from "@ths/backend/qbo-protocol";

import type { InventoryReply } from "@/lib/quickbooks";

export const INVENTORY_ROUTE = "/api/quickbooks/inventory";

export type ReadFailure =
  | { kind: "blocked"; problems: string[] }
  | { kind: "request_failed"; status: number | null }
  | { kind: "aborted" };

export type ReadOutcome = Collected<ReadFailure>;

type Posted = { kind: "reply"; reply: InventoryReply } | { kind: "failed"; failure: ReadFailure };

export type ReadMode = "saved" | "update";

export async function readInventory(
  mode: ReadMode,
  signal: AbortSignal,
  onProgress: (progress: ReadProgress) => void,
): Promise<ReadOutcome> {
  const posted = await post({ op: mode === "saved" ? "saved" : "start" }, signal);
  if (posted.kind === "failed") return posted;
  const reply = posted.reply;
  if (reply.kind === "blocked") return { kind: "failed", failure: reply };
  if (reply.kind !== "start") return { kind: "failed", failure: { kind: "request_failed", status: 200 } };
  if (reply.start.kind === "stopped") return { kind: "stopped", stop: reply.start.stop };
  return collectInventory(
    reply.start,
    async (cursor) => {
      const page = await post({ op: "page", cursor }, signal);
      if (page.kind === "failed") return page;
      if (page.reply.kind === "blocked") return { kind: "failed", failure: page.reply };
      if (page.reply.kind !== "page") return { kind: "failed", failure: { kind: "request_failed", status: 200 } };
      return { kind: "page", page: page.reply.page };
    },
    { onProgress },
  );
}

async function post(body: { op: "start" | "saved" } | { op: "page"; cursor: string }, signal: AbortSignal): Promise<Posted> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(INVENTORY_ROUTE, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal,
    });
    text = await response.text();
  } catch {
    return { kind: "failed", failure: signal.aborted ? { kind: "aborted" } : { kind: "request_failed", status: null } };
  }
  const reply = response.ok ? readReply(parseJson(text)) : null;
  if (reply === null) return { kind: "failed", failure: { kind: "request_failed", status: response.status } };
  return { kind: "reply", reply };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function readReply(json: unknown): InventoryReply | null {
  if (typeof json !== "object" || json === null || !("kind" in json)) return null;
  if (json.kind === "start" && "start" in json && conforms(readStartV, json.start)) return { kind: "start", start: json.start };
  if (json.kind === "page" && "page" in json && conforms(readPageV, json.page)) return { kind: "page", page: json.page };
  if (json.kind === "blocked" && "problems" in json && isStrings(json.problems)) return { kind: "blocked", problems: json.problems };
  return null;
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}
