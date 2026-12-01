import { describe, expect, it } from "vitest";

import {
  INTAKE_FORM_META,
  INTAKE_KINDS,
  NOTICE_STATES,
} from "@ths/backend/intake";

import {
  buildFormTabs,
  formTabHref,
  formatIntakeAddress,
  isEmbeddedSourcePath,
  kindBadgeTone,
  noticeBadgeMeta,
  parseFormTab,
  submissionSourcePath,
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

describe("formTabHref", () => {
  it("builds the root path for all and form query paths for specific kinds", () => {
    expect(formTabHref("all")).toBe("/intake");
    expect(formTabHref("contact")).toBe("/intake?form=contact");
    expect(formTabHref("quote")).toBe("/intake?form=quote");
    expect(formTabHref("individual")).toBe("/intake?form=individual");
    expect(formTabHref("credit_application")).toBe(
      "/intake?form=credit_application",
    );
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

  it("populates counts and marks only the active tab when counts are loaded", () => {
    const counts = {
      total: 14,
      byKind: {
        contact: 5,
        quote: 4,
        individual: 3,
        credit_application: 2,
      },
    };

    expect(buildFormTabs("credit_application", counts)).toEqual([
      { href: "/intake", label: "All", active: false, count: 14 },
      { href: "/intake?form=contact", label: "Contact", active: false, count: 5 },
      {
        href: "/intake?form=quote",
        label: "Quote Requests",
        active: false,
        count: 4,
      },
      {
        href: "/intake?form=individual",
        label: "Individual Inquiries",
        active: false,
        count: 3,
      },
      {
        href: "/intake?form=credit_application",
        label: "Credit Applications",
        active: true,
        count: 2,
      },
    ]);
  });
});

describe("kindBadgeTone", () => {
  it("maps every intake kind to its semantic badge tone", () => {
    expect(kindBadgeTone("contact")).toBe("neutral");
    expect(kindBadgeTone("quote")).toBe("info");
    expect(kindBadgeTone("individual")).toBe("positive");
    expect(kindBadgeTone("credit_application")).toBe("caution");
  });
});

describe("noticeBadgeMeta", () => {
  it("provides explicit text labels and tones for every notice state", () => {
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
