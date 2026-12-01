import { describe, expect, it } from "vitest";

import type { Id } from "@ths/backend/dataModel";
import {
  INTAKE_FORM_META,
  INTAKE_KINDS,
  NOTICE_STATES,
} from "@ths/backend/intake";
import {
  CONFIRMATION_STATES,
  INTAKE_DECLINE_REASON_MAX,
  INTAKE_SETTINGS_MAX_RECIPIENTS,
  INTAKE_STAGES,
  INTAKE_VIEWS,
  OUTCOME_LABELS,
} from "@ths/backend/intake-work";

import {
  FORM_VIEWS,
  addRecipient,
  buildCloseOutcome,
  buildFormTabs,
  describeConfirmationState,
  describeTimelineEntry,
  formTabHref,
  formatIntakeAddress,
  hasUnsavedFormSettings,
  initialCloseDialogState,
  intakeHref,
  isEmbeddedSourcePath,
  kindBadgeTone,
  noticeBadgeMeta,
  outcomeBadgeTone,
  parseDollarsToCents,
  parseFormTab,
  parseFormView,
  removeRecipient,
  stageBadgeMeta,
  submissionSourcePath,
  validateRecipientsForSave,
} from "./form-submissions";

describe("parseFormTab", () => {
  it("accepts every known intake kind", () => {
    for (const kind of INTAKE_KINDS) {
      expect(parseFormTab(kind)).toBe(kind);
    }
  });

  it("falls back to all for missing, blank, or unknown tab parameters", () => {
    expect(parseFormTab(null)).toBe("all");
    expect(parseFormTab(undefined)).toBe("all");
    expect(parseFormTab("")).toBe("all");
    expect(parseFormTab("all")).toBe("all");
    expect(parseFormTab("newsletter")).toBe("all");
    expect(parseFormTab("CONTACT")).toBe("all");
  });
});

describe("parseFormView", () => {
  it("accepts every view and orders New, Mine, Open, Closed, All", () => {
    expect(FORM_VIEWS.map((view) => view.id)).toEqual([
      "new",
      "mine",
      "open",
      "closed",
      "all",
    ]);
    for (const view of INTAKE_VIEWS) {
      expect(parseFormView(view)).toBe(view);
    }
  });

  it("defaults to new for missing, blank, or unknown view parameters", () => {
    expect(parseFormView(null)).toBe("new");
    expect(parseFormView(undefined)).toBe("new");
    expect(parseFormView("")).toBe("new");
    expect(parseFormView("archived")).toBe("new");
    expect(parseFormView("NEW")).toBe("new");
  });
});

describe("intakeHref and formTabHref", () => {
  it("omits default form and view parameters and keeps non-default combinations", () => {
    expect(intakeHref({ form: "all" })).toBe("/intake");
    expect(intakeHref({ form: "all", view: "new" })).toBe("/intake");
    expect(intakeHref({ form: "quote", view: "new" })).toBe(
      "/intake?form=quote",
    );
    expect(intakeHref({ form: "all", view: "mine" })).toBe("/intake?view=mine");
    expect(intakeHref({ form: "credit_application", view: "closed" })).toBe(
      "/intake?form=credit_application&view=closed",
    );
    expect(formTabHref("all")).toBe("/intake");
    expect(formTabHref("contact")).toBe("/intake?form=contact");
    expect(formTabHref("quote", "open")).toBe("/intake?form=quote&view=open");
  });
});

describe("buildFormTabs", () => {
  it("builds tabs in registry order with null counts before data loads", () => {
    expect(buildFormTabs("all")).toEqual([
      { href: "/intake", label: "All", active: true, count: null },
      ...INTAKE_KINDS.map((kind) => ({
        href: `/intake?form=${kind}`,
        label: INTAKE_FORM_META[kind].label,
        active: false,
        count: null,
      })),
    ]);
  });

  it("populates counts, marks active tab, and preserves non-default view without cursor params", () => {
    const counts = {
      newTotal: 14,
      new: {
        contact: 5,
        quote: 4,
        individual: 3,
        credit_application: 2,
      },
    };

    expect(buildFormTabs("credit_application", counts, "open")).toEqual([
      { href: "/intake?view=open", label: "All", active: false, count: 14 },
      {
        href: "/intake?form=contact&view=open",
        label: "Contact",
        active: false,
        count: 5,
      },
      {
        href: "/intake?form=quote&view=open",
        label: "Quote Requests",
        active: false,
        count: 4,
      },
      {
        href: "/intake?form=individual&view=open",
        label: "Individual Inquiries",
        active: false,
        count: 3,
      },
      {
        href: "/intake?form=credit_application&view=open",
        label: "Credit Applications",
        active: true,
        count: 2,
      },
    ]);
  });
});

describe("parseDollarsToCents", () => {
  it("converts whole dollars, commas, currency symbols, and exact cents to integer cents", () => {
    expect(parseDollarsToCents("5000")).toEqual({ ok: true, cents: 500_000 });
    expect(parseDollarsToCents("$5,000")).toEqual({ ok: true, cents: 500_000 });
    expect(parseDollarsToCents("  $25,000.50  ")).toEqual({
      ok: true,
      cents: 2_500_050,
    });
    expect(parseDollarsToCents("19.99")).toEqual({ ok: true, cents: 1_999 });
    expect(parseDollarsToCents("250.5")).toEqual({ ok: true, cents: 25_050 });
    expect(parseDollarsToCents("0.01")).toEqual({ ok: true, cents: 1 });
    expect(parseDollarsToCents(".50")).toEqual({ ok: true, cents: 50 });
    expect(parseDollarsToCents("1,000,000.00")).toEqual({
      ok: true,
      cents: 100_000_000,
    });
  });

  it("rejects empty, zero, negative, fractional cents, malformed, and over-limit amounts", () => {
    for (const bad of [
      "",
      "   ",
      "$",
      "0",
      "0.00",
      "$0.00",
      "-100",
      "-0.01",
      "10.001",
      "10.005",
      "10.500",
      "10.",
      "1,23",
      "1,,000",
      "abc",
      "1e4",
      "1000000.01",
      "999999999999999999999",
    ]) {
      expect(parseDollarsToCents(bad).ok, bad).toBe(false);
    }
  });
});

describe("buildCloseOutcome", () => {
  it("converts every simple outcome kind for its allowed forms", () => {
    expect(
      buildCloseOutcome("contact", {
        ...initialCloseDialogState("contact"),
        outcomeKind: "answered",
      }),
    ).toEqual({ ok: true, outcome: { kind: "answered" } });

    expect(
      buildCloseOutcome("quote", {
        ...initialCloseDialogState("quote"),
        outcomeKind: "quoted",
      }),
    ).toEqual({ ok: true, outcome: { kind: "quoted" } });

    expect(
      buildCloseOutcome("individual", {
        ...initialCloseDialogState("individual"),
        outcomeKind: "no_response",
      }),
    ).toEqual({ ok: true, outcome: { kind: "no_response" } });

    expect(
      buildCloseOutcome("credit_application", {
        ...initialCloseDialogState("credit_application"),
        outcomeKind: "spam",
      }),
    ).toEqual({ ok: true, outcome: { kind: "spam" } });
  });

  it("rejects outcomes disallowed for the form kind", () => {
    expect(
      buildCloseOutcome("contact", {
        ...initialCloseDialogState("contact"),
        outcomeKind: "quoted",
      }).ok,
    ).toBe(false);

    expect(
      buildCloseOutcome("individual", {
        ...initialCloseDialogState("individual"),
        outcomeKind: "approved",
        creditLimitDollars: "5000",
      }).ok,
    ).toBe(false);
  });

  it("builds lost outcomes and requires a known lost reason", () => {
    expect(
      buildCloseOutcome("quote", {
        ...initialCloseDialogState("quote"),
        outcomeKind: "lost",
        lostReason: "other_supplier",
      }),
    ).toEqual({
      ok: true,
      outcome: { kind: "lost", reason: "other_supplier" },
    });

    expect(
      buildCloseOutcome("quote", {
        ...initialCloseDialogState("quote"),
        outcomeKind: "lost",
        lostReason: "",
      }).ok,
    ).toBe(false);
  });

  it("builds approved credit outcomes with cents and fixed net_30 terms", () => {
    expect(
      buildCloseOutcome("credit_application", {
        ...initialCloseDialogState("credit_application"),
        outcomeKind: "approved",
        creditLimitDollars: "$15,000.50",
      }),
    ).toEqual({
      ok: true,
      outcome: {
        kind: "approved",
        limitCents: 1_500_050,
        terms: "net_30",
      },
    });

    expect(
      buildCloseOutcome("credit_application", {
        ...initialCloseDialogState("credit_application"),
        outcomeKind: "approved",
        creditLimitDollars: "15.125",
      }).ok,
    ).toBe(false);
  });

  it("builds declined credit outcomes with trimmed non-empty bounded reason", () => {
    expect(
      buildCloseOutcome("credit_application", {
        ...initialCloseDialogState("credit_application"),
        outcomeKind: "declined",
        declineReason: "  Missing trade references  ",
      }),
    ).toEqual({
      ok: true,
      outcome: { kind: "declined", reason: "Missing trade references" },
    });

    expect(
      buildCloseOutcome("credit_application", {
        ...initialCloseDialogState("credit_application"),
        outcomeKind: "declined",
        declineReason: "   ",
      }).ok,
    ).toBe(false);

    expect(
      buildCloseOutcome("credit_application", {
        ...initialCloseDialogState("credit_application"),
        outcomeKind: "declined",
        declineReason: "a".repeat(INTAKE_DECLINE_REASON_MAX + 1),
      }).ok,
    ).toBe(false);
  });

  it("builds duplicate outcomes only from available earlier submissions", () => {
    expect(
      buildCloseOutcome(
        "contact",
        {
          ...initialCloseDialogState("contact", ["rcpt_1", "rcpt_2"]),
          outcomeKind: "duplicate",
          duplicateOf: "rcpt_2",
        },
        ["rcpt_1", "rcpt_2"],
      ),
    ).toEqual({
      ok: true,
      outcome: { kind: "duplicate", of: "rcpt_2" },
    });

    expect(
      buildCloseOutcome(
        "contact",
        {
          ...initialCloseDialogState("contact"),
          outcomeKind: "duplicate",
          duplicateOf: "rcpt_1",
        },
        [],
      ).ok,
    ).toBe(false);

    expect(
      buildCloseOutcome(
        "contact",
        {
          ...initialCloseDialogState("contact", ["rcpt_1"]),
          outcomeKind: "duplicate",
          duplicateOf: "rcpt_other",
        },
        ["rcpt_1"],
      ).ok,
    ).toBe(false);
  });
});

describe("describeConfirmationState", () => {
  it("maps every ConfirmationState to sent, skipped, failed, or pending", () => {
    const mapped = Object.fromEntries(
      CONFIRMATION_STATES.map((state) => [
        state,
        describeConfirmationState(state).state,
      ]),
    );
    expect(mapped).toEqual({
      sent: "sent",
      skipped: "skipped",
      rejected: "failed",
      unknown: "failed",
      pending: "pending",
      sending: "pending",
    });
  });
});

describe("describeTimelineEntry", () => {
  const staff = {
    names: { u_alice: "Alice Chen", u_bob: "Bob Lee" },
    you: "u_alice",
  };

  it("describes taken, takeover, note, closed outcomes, and reopened entries in plain words", () => {
    expect(describeTimelineEntry({ kind: "taken" }, staff)).toBe("Took it");
    expect(
      describeTimelineEntry({ kind: "taken", from: "u_bob" }, staff),
    ).toBe("Took it over from Bob Lee");
    expect(
      describeTimelineEntry({ kind: "taken", from: "u_alice" }, staff),
    ).toBe("Took it over from you");
    expect(
      describeTimelineEntry({ kind: "taken", from: "u_gone" }, staff),
    ).toBe("Took it over from Former staff");
    expect(
      describeTimelineEntry({ kind: "note", text: "Left a voicemail." }, staff),
    ).toBe("Left a voicemail.");
    expect(describeTimelineEntry({ kind: "reopened" }, staff)).toBe("Reopened");
    expect(
      describeTimelineEntry(
        { kind: "closed", outcome: { kind: "answered" } },
        staff,
      ),
    ).toBe("Closed as Answered");
    expect(
      describeTimelineEntry(
        { kind: "closed", outcome: { kind: "lost", reason: "price" } },
        staff,
      ),
    ).toBe("Closed as Lost (Price)");
    expect(
      describeTimelineEntry(
        {
          kind: "closed",
          outcome: {
            kind: "approved",
            limitCents: 2_500_000,
            terms: "net_30",
          },
        },
        staff,
      ),
    ).toBe("Closed as Approved ($25,000.00, Net 30)");
    expect(
      describeTimelineEntry(
        {
          kind: "closed",
          outcome: { kind: "declined", reason: "Insufficient credit history" },
        },
        staff,
      ),
    ).toBe("Closed as Declined (Insufficient credit history)");
    expect(
      describeTimelineEntry(
        {
          kind: "closed",
          outcome: {
            kind: "duplicate",
            of: "rcpt_1" as Id<"intakeRequests">,
          },
        },
        staff,
      ),
    ).toBe("Closed as Duplicate");
  });
});

describe("recipient list editing rules", () => {
  it("trims and lowercases new recipients, rejects invalid addresses and duplicates, and enforces max count", () => {
    expect(addRecipient([], "  Sales@TotalHealth.Supply  ")).toEqual({
      ok: true,
      recipients: ["sales@totalhealth.supply"],
    });

    expect(
      addRecipient(["sales@totalhealth.supply"], "SALES@totalhealth.supply").ok,
    ).toBe(false);

    for (const bad of [
      "",
      "   ",
      "not-an-email",
      "a@b",
      "has space@example.com",
      `${"a".repeat(250)}@b.co`,
    ]) {
      expect(addRecipient([], bad).ok, bad).toBe(false);
    }

    const full = Array.from(
      { length: INTAKE_SETTINGS_MAX_RECIPIENTS },
      (_, index) => `team${index}@totalhealth.supply`,
    );
    expect(addRecipient(full, "extra@totalhealth.supply").ok).toBe(false);
  });

  it("removes recipients case-insensitively and validates save constraints", () => {
    expect(
      removeRecipient(
        ["sales@totalhealth.supply", "care@totalhealth.supply"],
        "SALES@totalhealth.supply",
      ),
    ).toEqual(["care@totalhealth.supply"]);

    expect(validateRecipientsForSave([]).ok).toBe(false);
    expect(validateRecipientsForSave(["bad-email"]).ok).toBe(false);
    expect(
      validateRecipientsForSave([
        "  Sales@TotalHealth.Supply ",
        "sales@totalhealth.supply",
        "care@totalhealth.supply",
      ]),
    ).toEqual({
      ok: true,
      recipients: ["sales@totalhealth.supply", "care@totalhealth.supply"],
    });
  });

  it("detects unsaved form settings changes", () => {
    const saved = { recipients: ["a@ths.com"], confirm: true };
    expect(hasUnsavedFormSettings(saved, null)).toBe(false);
    expect(
      hasUnsavedFormSettings(saved, { recipients: ["a@ths.com"], confirm: true }),
    ).toBe(false);
    expect(
      hasUnsavedFormSettings(saved, {
        recipients: ["a@ths.com"],
        confirm: false,
      }),
    ).toBe(true);
    expect(
      hasUnsavedFormSettings(saved, {
        recipients: ["a@ths.com", "b@ths.com"],
        confirm: true,
      }),
    ).toBe(true);
  });
});

describe("badge metadata", () => {
  it("maps every intake kind, stage, outcome, and notice state", () => {
    expect(kindBadgeTone("contact")).toBe("neutral");
    expect(kindBadgeTone("quote")).toBe("info");
    expect(kindBadgeTone("individual")).toBe("positive");
    expect(kindBadgeTone("credit_application")).toBe("caution");

    expect(
      Object.fromEntries(
        INTAKE_STAGES.map((stage) => [stage, stageBadgeMeta(stage)]),
      ),
    ).toEqual({
      new: { label: "New", tone: "info" },
      open: { label: "Open", tone: "caution" },
      closed: { label: "Closed", tone: "neutral" },
    });

    for (const outcomeKind of Object.keys(OUTCOME_LABELS) as Array<
      keyof typeof OUTCOME_LABELS
    >) {
      expect(outcomeBadgeTone(outcomeKind)).toBeTruthy();
    }

    expect(
      Object.fromEntries(
        NOTICE_STATES.map((state) => [state, noticeBadgeMeta(state)]),
      ),
    ).toEqual({
      pending: { label: "Email pending", tone: "neutral" },
      unconfigured: { label: "Email not configured", tone: "neutral" },
      sending: { label: "Sending email", tone: "info" },
      accepted: { label: "Email accepted", tone: "positive" },
      rejected: { label: "Email rejected", tone: "critical" },
      unknown: { label: "Delivery unconfirmed", tone: "caution" },
    });
  });
});

describe("formatIntakeAddress", () => {
  it("formats street with suite and city/state/postal line", () => {
    expect(
      formatIntakeAddress({
        street: "1200 Medical Pkwy",
        suite: "Suite 400",
        city: "Austin",
        state: "TX",
        postalCode: "78756",
      }),
    ).toEqual(["1200 Medical Pkwy, Suite 400", "Austin, TX 78756"]);
  });

  it("omits empty or missing suite cleanly", () => {
    expect(
      formatIntakeAddress({
        street: "500 Oak Ave",
        city: "Dallas",
        state: "TX",
        postalCode: "75201",
      }),
    ).toEqual(["500 Oak Ave", "Dallas, TX 75201"]);

    expect(
      formatIntakeAddress({
        street: "500 Oak Ave",
        suite: "   ",
        city: "Dallas",
        state: "TX",
        postalCode: "75201",
      }),
    ).toEqual(["500 Oak Ave", "Dallas, TX 75201"]);
  });
});

describe("submissionSourcePath", () => {
  it("returns the trimmed explicit sourcePath when non-empty", () => {
    expect(submissionSourcePath("individual", "/")).toBe("/");
    expect(submissionSourcePath("quote", "/urgent-care-solutions")).toBe(
      "/urgent-care-solutions",
    );
    expect(submissionSourcePath("contact", "  /spring-promo  ")).toBe(
      "/spring-promo",
    );
  });

  it("falls back to the canonical dedicated route when sourcePath is missing or blank", () => {
    expect(submissionSourcePath("contact", null)).toBe("/contact");
    expect(submissionSourcePath("quote", undefined)).toBe("/request-a-quote");
    expect(submissionSourcePath("individual", "")).toBe("/individual-supplies");
    expect(submissionSourcePath("credit_application", "   ")).toBe(
      "/credit-application",
    );

    for (const kind of INTAKE_KINDS) {
      expect(submissionSourcePath(kind, null)).toBe(INTAKE_FORM_META[kind].route);
      expect(submissionSourcePath(kind, undefined)).toBe(
        INTAKE_FORM_META[kind].route,
      );
      expect(submissionSourcePath(kind, "  ")).toBe(INTAKE_FORM_META[kind].route);
    }
  });
});

describe("isEmbeddedSourcePath", () => {
  it("returns false for missing, blank, or dedicated routes", () => {
    for (const kind of INTAKE_KINDS) {
      const route = INTAKE_FORM_META[kind].route;
      expect(isEmbeddedSourcePath(kind, null)).toBe(false);
      expect(isEmbeddedSourcePath(kind, undefined)).toBe(false);
      expect(isEmbeddedSourcePath(kind, "")).toBe(false);
      expect(isEmbeddedSourcePath(kind, "   ")).toBe(false);
      expect(isEmbeddedSourcePath(kind, route)).toBe(false);
      expect(isEmbeddedSourcePath(kind, `  ${route}  `)).toBe(false);
    }
  });

  it("returns true when sourcePath differs from the dedicated route", () => {
    expect(isEmbeddedSourcePath("individual", "/")).toBe(true);
    expect(isEmbeddedSourcePath("quote", "/urgent-care-solutions")).toBe(true);
    expect(isEmbeddedSourcePath("contact", "/spring-promo")).toBe(true);
    expect(isEmbeddedSourcePath("credit_application", "/partner-onboarding")).toBe(
      true,
    );
    expect(isEmbeddedSourcePath("quote", "/contact")).toBe(true);
    expect(isEmbeddedSourcePath("contact", "  /spring-promo  ")).toBe(true);
  });
});
