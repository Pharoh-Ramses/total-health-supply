import { catalogSitemapIndexLocations, renderSitemapIndex } from "@/lib/seo/sitemap-data";

export const revalidate = 3600;

export async function GET(): Promise<Response> {
  const xml = renderSitemapIndex(await catalogSitemapIndexLocations());
  return new Response(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
