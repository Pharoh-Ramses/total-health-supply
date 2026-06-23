import type { CollectionConfig } from "payload";

import { authenticated } from "./access";

export const Purchases: CollectionConfig = {
  slug: "purchases",
  dbName: "payload_purchases",
  labels: {
    singular: "Purchase",
    plural: "Purchases",
  },
  admin: {
    useAsTitle: "purchaseKey",
    defaultColumns: ["purchaseKey", "customerEmail", "sku", "quantity", "total", "datePurchased"],
    group: "Commerce",
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: "purchaseKey",
      type: "text",
      label: "Purchase key",
      unique: true,
      index: true,
      required: true,
    },
    {
      name: "order",
      type: "relationship",
      relationTo: "orders",
      index: true,
    },
    {
      name: "orderWooCommerceId",
      type: "number",
      label: "WooCommerce order ID",
      index: true,
      required: true,
    },
    { name: "orderNumber", type: "text", label: "Order number", index: true },
    {
      name: "lineItemWooCommerceId",
      type: "number",
      label: "WooCommerce line item ID",
      index: true,
      required: true,
    },
    {
      name: "customer",
      type: "relationship",
      relationTo: "customers",
      index: true,
    },
    {
      name: "customerWooCommerceId",
      type: "number",
      label: "WooCommerce customer/user ID",
      index: true,
    },
    { name: "customerEmail", type: "email", label: "Customer email", index: true },
    {
      name: "product",
      type: "relationship",
      relationTo: "products",
      index: true,
    },
    {
      name: "productWooCommerceId",
      type: "number",
      label: "WooCommerce product ID",
      index: true,
    },
    {
      name: "variationWooCommerceId",
      type: "number",
      label: "WooCommerce variation ID",
      index: true,
    },
    { name: "name", type: "text", required: true, index: true },
    { name: "sku", type: "text", label: "SKU", index: true },
    { name: "quantity", type: "number", required: true },
    { name: "subtotal", type: "number" },
    { name: "total", type: "number", index: true },
    { name: "totalTax", type: "number", label: "Total tax" },
    { name: "price", type: "number" },
    { name: "datePurchased", type: "date", label: "Date purchased", index: true },
    { name: "orderStatus", type: "text", label: "Order status", index: true },
    {
      name: "importedAt",
      type: "date",
      label: "Imported at",
      admin: { readOnly: true },
    },
    {
      name: "lastSyncedAt",
      type: "date",
      label: "Last synced at",
      admin: { readOnly: true },
    },
  ],
};
