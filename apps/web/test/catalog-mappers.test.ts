import { expect, test } from "vitest";

import {
  mapCatalogDetail,
  mapCatalogListItem,
  type CatalogRow,
} from "@/lib/catalog/mappers";

const baseRow: CatalogRow = {
  skuId: "sku_bx",
  sku: "SYR-BX",
  title: "Tuberculin Syringe 1mL",
  slug: "tuberculin-syringe-1ml",
  description: "<p>Sterile tuberculin syringe</p>",
  packaging: "Box of 100",
  brand: "BD",
  distributionClass: "otc",
  imageUrl: "https://cdn.example/syr.jpg",
  retailPrice: 12.5,
  advertisedPrice: 11.25,
  available: 15,
  categories: [{ slug: "wound-care", title: "Wound Care" }],
};

test("mapCatalogListItem maps multi-variant grouped rows to variable items with price ranges", () => {
  const item = mapCatalogListItem({
    ...baseRow,
    productId: "prod_syr",
    variantCount: 3,
    minRetailPrice: 12.5,
    maxRetailPrice: 110,
    minAdvertisedPrice: 11.25,
    maxAdvertisedPrice: 99,
  });

  expect(item).toMatchObject({
    _id: "sku_bx",
    slug: "tuberculin-syringe-1ml",
    title: "Tuberculin Syringe 1mL",
    productType: "variable",
    variationCount: 3,
    minVariationPrice: 11.25,
    maxVariationPrice: 99,
    primaryAttributeName: "Option",
    price: 11.25,
    regularPrice: 12.5,
    onSale: true,
    packaging: "Box of 100",
    stockStatus: "instock",
  });
});

test("mapCatalogListItem maps single-variant grouped rows to simple items", () => {
  const item = mapCatalogListItem({
    ...baseRow,
    productId: "prod_syr",
    variantCount: 1,
    minRetailPrice: 12.5,
    maxRetailPrice: 12.5,
    minAdvertisedPrice: 11.25,
    maxAdvertisedPrice: 11.25,
  });

  expect(item).toMatchObject({
    productType: "simple",
    variationCount: 0,
    minVariationPrice: null,
    maxVariationPrice: null,
    primaryAttributeName: null,
    price: 11.25,
    regularPrice: 12.5,
    onSale: true,
  });
});

test("mapCatalogDetail populates leaf-SKU variations and selectedSkuId for multi-variant rows", () => {
  const detail = mapCatalogDetail({
    ...baseRow,
    productId: "prod_syr",
    variantCount: 2,
    minRetailPrice: 12.5,
    maxRetailPrice: 110,
    minAdvertisedPrice: 11.25,
    maxAdvertisedPrice: 110,
    selectedSkuId: "sku_cs",
    variants: [
      {
        skuId: "sku_bx",
        sku: "SYR-BX",
        slug: "tuberculin-syringe-1ml-bx",
        label: "27G x 1/2 in, Box of 100 (BX)",
        wooCommerceId: 501,
        description: "<p>Pack size: Box of 100</p>",
        packaging: "Box of 100",
        imageUrl: "https://cdn.example/syr-bx.jpg",
        retailPrice: 12.5,
        advertisedPrice: 11.25,
        onHand: 0,
        reserved: 0,
        available: 0,
        inStock: false,
      },
      {
        skuId: "sku_cs",
        sku: "SYR-CS",
        slug: "tuberculin-syringe-1ml-cs",
        label: "27G x 1/2 in, Case of 1000 (CS)",
        description: "Case of 1000 syringes",
        packaging: "Case of 1000",
        imageUrl: null,
        retailPrice: 110,
        advertisedPrice: 110,
        onHand: 15,
        reserved: 0,
        available: 15,
        inStock: true,
      },
    ],
  });

  expect(detail).toMatchObject({
    productType: "variable",
    variationCount: 2,
    minVariationPrice: 11.25,
    maxVariationPrice: 110,
    primaryAttributeName: "Option",
    selectedSkuId: "sku_cs",
    brand: { _id: "bd", title: "BD" },
  });
  expect(detail.variations).toEqual([
    {
      wooCommerceId: 501,
      skuId: "sku_bx",
      slug: "tuberculin-syringe-1ml-bx",
      sku: "SYR-BX",
      name: "27G x 1/2 in, Box of 100 (BX)",
      descriptionHtml: "<p>Pack size: Box of 100</p>",
      packaging: "Box of 100",
      sellingUnit: "Box of 100",
      attributes: [],
      price: 11.25,
      regularPrice: 12.5,
      salePrice: 11.25,
      onSale: true,
      stockStatus: "instock",
      manageStock: false,
      stockQuantity: 0,
      imageUrl: "https://cdn.example/syr-bx.jpg",
      imageAlt: "Tuberculin Syringe 1mL — 27G x 1/2 in, Box of 100 (BX)",
    },
    {
      wooCommerceId: 2,
      skuId: "sku_cs",
      slug: "tuberculin-syringe-1ml-cs",
      sku: "SYR-CS",
      name: "27G x 1/2 in, Case of 1000 (CS)",
      descriptionHtml: "<p>Case of 1000 syringes</p>",
      packaging: "Case of 1000",
      sellingUnit: "Case of 1,000",
      attributes: [],
      price: 110,
      regularPrice: 110,
      salePrice: null,
      onSale: false,
      stockStatus: "instock",
      manageStock: true,
      stockQuantity: 15,
      imageUrl: null,
      imageAlt: "Tuberculin Syringe 1mL — 27G x 1/2 in, Case of 1000 (CS)",
    },
  ]);
});

test("mapCatalogDetail collapses a single-variant row into a simple product preserving leaf SKU metadata", () => {
  const detail = mapCatalogDetail({
    ...baseRow,
    description: null,
    packaging: null,
    productId: "prod_syr",
    variantCount: 1,
    variants: [
      {
        skuId: "sku_only",
        sku: "SYR-ONLY",
        slug: "tuberculin-syringe-only",
        label: "Box of 100",
        description: "<table><tr><td>Packaging</td><td>Box of 100</td></tr></table>",
        packaging: "Box of 100",
        imageUrl: "https://cdn.example/only.jpg",
        retailPrice: 14,
        advertisedPrice: 12,
        onHand: 5,
        reserved: 1,
        available: 4,
        inStock: true,
      },
    ],
  });

  expect(detail).toMatchObject({
    _id: "sku_only",
    sku: "SYR-ONLY",
    slug: "tuberculin-syringe-1ml",
    productType: "simple",
    variationCount: 0,
    minVariationPrice: null,
    maxVariationPrice: null,
    primaryAttributeName: null,
    price: 12,
    regularPrice: 14,
    onSale: true,
    packaging: "Box of 100",
    imageUrl: "https://cdn.example/only.jpg",
    manageStock: true,
    stockQuantity: 4,
    variations: [],
  });
  expect(detail.descriptionHtml).toContain("<table>");
});

test("the explicit pack on a leaf title survives the catalog and cart reads", () => {
  const item = {
    ...baseRow,
    sku: "DUK 6412",
    title: 'Dukal™ Gauze Sponge 4" x 4", 12-Ply Sterile (Box of 50)',
    packaging: null,
    description: "<li>25 Packs Per Box</li><li>2 Sponges Pack</li>",
  };
  expect(mapCatalogListItem(item).sellingUnit).toBe("Box of 50");
  expect(mapCatalogDetail(item).sellingUnit).toBe("Box of 50");
  expect(mapCatalogDetail({ ...item, sku: "DUK 6412-EA" }).sellingUnit).toBe("Each");
  expect(mapCatalogDetail({ ...item, title: "Sponges (Box of 50 / Case of 200)" }).sellingUnit).toBeNull();
});
