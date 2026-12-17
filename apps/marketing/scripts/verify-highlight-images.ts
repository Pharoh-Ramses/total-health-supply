import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { PublicHighlightCard } from "../components/public-highlight-card";

function card(sku: string, imageUrl: string | null) {
  return renderToStaticMarkup(
    createElement(PublicHighlightCard, {
      item: {
        id: "strip",
        sku,
        title: "HCG test strip",
        slug: "hcg-test-strip",
        imageAlt: "HCG test strip",
        imageUrl,
        publicPrice: 10,
        compareAtPrice: null,
        categorySlugs: [],
      },
    }),
  );
}

process.env.NEXT_PUBLIC_SITE_URL = "https://www.example.com";
process.env.NEXT_PUBLIC_MARKETING_URL = "https://www.example.com";
process.env.NEXT_PUBLIC_SHOP_URL = "https://shop.example.com";

for (const [topology, origin] of [
  ["standalone", "https://shop.example.com"],
  ["composite", "https://www.example.com"],
]) {
  process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY = topology;
  const illustrated = card("WOO-84688", null);
  assert.ok(
    illustrated.includes(
      `src="${origin}/shop-static/product-illustrations/hcg-strip.webp"`,
    ),
  );
  assert.match(illustrated, /AI illustration/);
  const photographed = card("WOO-84688", "/supplier.jpg");
  assert.match(photographed, /supplier\.jpg/);
  assert.doesNotMatch(photographed, /AI illustration/);
  assert.match(card("unknown", null), /No image/);
}
