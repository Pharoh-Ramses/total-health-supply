import type {
  PAGE_BY_PATH_QUERY_RESULT,
  PUBLISHED_INDEX_QUERY_RESULT,
} from "@/sanity/generated/types";

type PageResult = NonNullable<PAGE_BY_PATH_QUERY_RESULT["page"]>;

type SectionOf<T> = T extends { sections?: infer Sections | null }
  ? Sections extends readonly (infer Item)[]
    ? Item
    : never
  : never;

export type MarketingSection = SectionOf<PageResult>;
export type MarketingPage = Omit<PageResult, "sections"> & {
  sections: MarketingSection[];
};
export type PublishedIndex = PUBLISHED_INDEX_QUERY_RESULT;

export type MarketingLink = NonNullable<
  Extract<MarketingSection, { _type: "hero" }>["primaryLink"]
>;
