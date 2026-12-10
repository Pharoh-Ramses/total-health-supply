import { describe, expect, it } from "vitest";

import { parseCatalogCsv } from "./catalog-csv";

function parse(classCell: string) {
  return parseCatalogCsv(`sku,title,class\nPEP-1,Semaglutide,${classCell}`);
}

describe("parseCatalogCsv class column", () => {
  it("accepts restricted", () => {
    expect(parse("restricted")).toEqual({
      ok: true,
      rows: [
        {
          line: 2,
          sku: "PEP-1",
          title: "Semaglutide",
          distributionClass: "restricted",
        },
      ],
      issues: [],
    });
  });

  it("rejects an unknown class", () => {
    expect(parse("controlled")).toEqual({
      ok: true,
      rows: [],
      issues: [
        {
          line: 2,
          message:
            "Class must be otc, provider_only, restricted, or unclassified.",
        },
      ],
    });
  });
});
