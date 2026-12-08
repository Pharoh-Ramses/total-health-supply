import type { RemovedReason } from "@/lib/checkout/plan";
import {
  listStates,
  RX_STEP_ID,
  rxRowId,
  stateName,
} from "@/lib/members/prescription";

export const PRESCRIPTION_ACCESS_HREF = `/account/practice#${RX_STEP_ID}`;

/** What checkout tells the buyer about a line it left out: a short label, why, and where to fix it. */
export type RemovedCopy = {
  label: string;
  detail: string;
  action: { text: string; href: string } | null;
};

export function removedCopy(
  reason: RemovedReason,
  shipToState: string | null,
  approvedStates: ReadonlyArray<string>,
): RemovedCopy {
  const state = shipToState ? stateName(shipToState) : null;
  switch (reason) {
    case "not_sold":
      return {
        label: "Not available to order",
        detail:
          "This product can't be ordered online. Remove it, or contact customer care.",
        action: null,
      };
    case "no_license":
      return {
        label: "Needs prescription approval",
        detail:
          "Prescription products need your practice's prescription access. Request it from your Membership page. We verify the license with the state board, usually within one business day.",
        action: {
          text: "Request prescription access",
          href: PRESCRIPTION_ACCESS_HREF,
        },
      };
    case "not_approved":
      return {
        label: "Needs prescription approval",
        detail: `Your practice isn't approved for prescription products${state ? ` in ${state}` : ""} yet. See where your request stands on your Membership page.`,
        action: {
          text: "Check prescription access",
          href: PRESCRIPTION_ACCESS_HREF,
        },
      };
    case "expired":
      return {
        label: "Prescription approval expired",
        detail: `Your ${state ?? "prescription"} approval has expired. Send your renewed license to order prescription products again.`,
        action: {
          text: "Renew prescription access",
          href: shipToState
            ? `/account/practice#${rxRowId(shipToState)}`
            : PRESCRIPTION_ACCESS_HREF,
        },
      };
    case "other_state": {
      // A null ship-to asks about any state, so this reason always names one.
      const name = state ?? "this state";
      return {
        label: `Needs prescription approval for ${shipToState ?? "this state"}`,
        detail:
          approvedStates.length > 0
            ? `Your practice is approved for ${listStates(approvedStates)}. Orders shipping to ${name} need a verified license for ${name}.`
            : `Your practice has no prescription access for ${name}. Request it from your Membership page.`,
        action: {
          text: `Request access for ${name}`,
          href: PRESCRIPTION_ACCESS_HREF,
        },
      };
    }
  }
}
