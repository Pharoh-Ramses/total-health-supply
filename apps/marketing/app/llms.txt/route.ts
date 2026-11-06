import { getMarketingOrigin, getShopOrigin } from "@/lib/origins";
import { marketingRoutes } from "@/lib/routes";
import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo/metadata";

export function GET(): Response {
  const site = getMarketingOrigin();
  const shop = getShopOrigin();
  const pages = marketingRoutes()
    .map((route) => {
      const path = route.path === "/" ? "" : route.path;
      return `- ${site}${path}`;
    })
    .join("\n");

  const body = `# ${SITE_NAME}

> ${SITE_DEFAULT_DESCRIPTION}

## Pages

${pages}

Product search and orders stay on the shop at ${shop}/search?q={query}.
`;

  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
