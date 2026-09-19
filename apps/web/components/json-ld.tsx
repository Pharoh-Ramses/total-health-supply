import { serializeJsonLd } from "@/lib/seo/json-ld";

type JsonLdScriptProps = {
  data: unknown;
};

/** Trusted JSON-LD only — callers must pass first-party schema objects. */
export function JsonLdScript({ data }: JsonLdScriptProps) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
