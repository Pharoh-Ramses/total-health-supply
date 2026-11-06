import { stegaClean } from "next-sanity";

import { publicIndexEntries } from "@/lib/cms/index-model";
import { readPublishedIndex } from "@/lib/cms/readers";
import { getMarketingOrigin, getShopOrigin } from "@/lib/origins";
import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo/metadata";

export async function GET(): Promise<Response> {
  const site = getMarketingOrigin();
  const shop = getShopOrigin();
  const index = await readPublishedIndex({ stega: false });
  const description =
    stegaClean(index.settings?.defaultDescription ?? "").trim() || SITE_DEFAULT_DESCRIPTION;
  const pages = publicIndexEntries(index)
    .map((route) => {
      const path = route.path === "/" ? "" : route.path;
      return `- ${site}${path}`;
    })
    .join("\n");

  const body = `# ${SITE_NAME}

> ${description}

## Pages

${pages}

Product search and orders stay on the shop at ${shop}/search?q={query}.
`;

  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
