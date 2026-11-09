"use server";

import { requireWmsAccess } from "@/lib/require-wms-access";
import {
  wmsCommand,
  type WmsCommandArgs,
  type WmsCommandName,
  type WmsCommandResult,
} from "@/lib/wms-command";

/** The one staff write path from the browser. Server actions take direct POSTs, so access is checked here. */
export async function runCommand<K extends WmsCommandName>(
  command: K,
  args: WmsCommandArgs<K>,
): Promise<WmsCommandResult<K>> {
  const actor = await requireWmsAccess();
  return await wmsCommand(actor, command, args);
}
