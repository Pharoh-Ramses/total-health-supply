"use client";

import { useState } from "react";

import type { Notice } from "@/components/ui";
import { runCommand } from "@/lib/actions";
import type {
  WmsCommandArgs,
  WmsCommandName,
  WmsCommandResult,
} from "@/lib/wms-command";

type Success<K extends WmsCommandName> = Extract<
  WmsCommandResult<K>,
  { ok: true }
>["result"];

export function useCommand() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function run<K extends WmsCommandName>(
    command: K,
    args: WmsCommandArgs<K>,
    describe?: (result: Success<K>) => string | null,
  ): Promise<WmsCommandResult<K>> {
    setBusy(true);
    setNotice(null);
    try {
      const outcome = await runCommand(command, args);
      if (!outcome.ok) {
        setNotice({ tone: "error", text: outcome.message });
      } else {
        const text = describe?.(outcome.result);
        if (text) setNotice({ tone: "ok", text });
      }
      return outcome;
    } catch {
      const outcome = {
        ok: false as const,
        code: "failed",
        message:
          "The request did not finish. Check the record before trying again.",
      };
      setNotice({ tone: "error", text: outcome.message });
      return outcome;
    } finally {
      setBusy(false);
    }
  }

  return { run, busy, notice, setNotice };
}
