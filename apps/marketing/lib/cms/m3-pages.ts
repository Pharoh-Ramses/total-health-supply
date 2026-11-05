import { draftIdFor, documentIdForPath, sourceHash, stableKey } from "@/lib/cms/ids";
import { ORDERING_STEPS, ORDERING_SUMMARY, ORDERING_TITLE } from "@/lib/ordering";

export const M3_QUOTE_PATH = "/request-a-quote" as const;
export const M3_ORDERING_PATH = "/how-ordering-works" as const;

export type M3SeedDocument = {
  draftId: string;
  publishedId: string;
  type: "landingPage";
  document: Record<string, unknown>;
};

export function m3SeedDocuments(source = "m3-ordering-v1"): M3SeedDocument[] {
  return [quoteSeed(source), orderingSeed(source)];
}

export function m3CreateMutations(
  documents: readonly M3SeedDocument[],
  existingIds: ReadonlySet<string>,
): Array<{ createIfNotExists: Record<string, unknown> }> {
  return documents
    .filter((document) => !existingIds.has(document.draftId) && !existingIds.has(document.publishedId))
    .map((document) => ({
      createIfNotExists: {
        ...document.document,
        _id: document.draftId,
        _type: document.type,
      },
    }));
}

function quoteSeed(source: string): M3SeedDocument {
  const publishedId = documentIdForPath(M3_QUOTE_PATH);
  const document = {
    title: "Request pricing",
    slug: { _type: "slug", current: "request-a-quote" },
    seo: {
      title: "Request pricing",
      description:
        "Ask Total Health Supply to price supplies for a care setting. A request is not an order or an agreed price.",
    },
    sections: [
      hero("Request pricing", "Tell us the organization, the lines, and any practice or product context. We record the request. It does not reserve stock or set a price."),
      {
        _key: stableKey("m3-quote-note"),
        _type: "richText",
        heading: "What this request is",
        body: [
          block(
            "Use the form on this page for organization, reply details, quantities, and optional context. Payment still clears before procurement and shipping.",
          ),
        ],
      },
    ],
    provenance: provenance(source, "request-a-quote"),
  };
  return { draftId: draftIdFor(publishedId), publishedId, type: "landingPage", document };
}

function orderingSeed(source: string): M3SeedDocument {
  const publishedId = documentIdForPath(M3_ORDERING_PATH);
  const document = {
    title: ORDERING_TITLE,
    slug: { _type: "slug", current: "how-ordering-works" },
    seo: { title: ORDERING_TITLE, description: ORDERING_SUMMARY },
    sections: [
      hero(ORDERING_TITLE, ORDERING_SUMMARY),
      {
        _key: stableKey("m3-ordering-steps"),
        _type: "orderingSteps",
        heading: ORDERING_TITLE,
        steps: ORDERING_STEPS.map((step) => ({
          _key: stableKey(step.title),
          title: step.title,
          text: step.text,
        })),
      },
    ],
    provenance: provenance(source, "how-ordering-works"),
  };
  return { draftId: draftIdFor(publishedId), publishedId, type: "landingPage", document };
}

function hero(heading: string, summary: string) {
  return {
    _key: stableKey(heading),
    _type: "hero",
    heading,
    summary,
    primaryLink: {
      _type: "link",
      _key: stableKey(`${heading}-shop`),
      label: "Shop supplies",
      destination: "shop",
      shopPath: "/products",
    },
  };
}

function block(text: string) {
  return {
    _key: stableKey(text),
    _type: "block",
    style: "normal",
    markDefs: [],
    children: [{ _key: stableKey(`${text}-span`), _type: "span", text, marks: [] }],
  };
}

function provenance(source: string, slug: string) {
  return {
    source,
    sourceHash: sourceHash({ source, slug }),
    importedAt: "2026-11-05T00:00:00.000Z",
  };
}
