import type { FunctionReturnType } from "convex/server";
import { api } from "@ths/backend/api";

type Row = FunctionReturnType<typeof api.clients.directory>[number];

export type Standing = {
  label: string;
  tone: "positive" | "neutral" | "caution" | "info";
};

export function standing(client: Pick<Row, "membership" | "storefront">): Standing {
  if (client.storefront) return { label: `Runs ${client.storefront.name}`, tone: "info" };
  switch (client.membership?.status) {
    case "approved":
      return { label: "Member", tone: "positive" };
    case "pending":
      return { label: "Awaiting approval", tone: "caution" };
    case "declined":
      return { label: "Declined", tone: "neutral" };
    default:
      return { label: "No membership", tone: "neutral" };
  }
}
