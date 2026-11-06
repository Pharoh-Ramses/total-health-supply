import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo/metadata";

export const revalidate = 3600;

const manifest = {
  name: SITE_NAME,
  short_name: "THS",
  description: SITE_DEFAULT_DESCRIPTION,
  start_url: "/products",
  scope: "/",
  id: "/products",
  icons: [
    {
      src: "/shop-static/android-chrome-192x192.png",
      sizes: "192x192",
      type: "image/png",
    },
    {
      src: "/shop-static/android-chrome-512x512.png",
      sizes: "512x512",
      type: "image/png",
    },
  ],
  theme_color: "#00ace0",
  background_color: "#ffffff",
  display: "standalone",
};

export function GET(): Response {
  return new Response(JSON.stringify(manifest), {
    headers: {
      "content-type": "application/manifest+json; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
