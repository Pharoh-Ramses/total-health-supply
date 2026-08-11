import type { CollectionConfig } from "payload";

import { authenticated } from "./access";

export const Subscriptions: CollectionConfig = {
  slug: "subscriptions",
  dbName: "payload_subscriptions",
  labels: {
    singular: "Subscription",
    plural: "Subscriptions",
  },
  admin: {
    useAsTitle: "name",
    defaultColumns: [
      "name",
      "customerEmail",
      "frequency",
      "status",
      "quantity",
      "nextDeliveryAt",
    ],
    group: "Commerce",
    description:
      "Subscribe & Save standing orders created at Square checkout.",
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: "subscriptionKey",
      type: "text",
      label: "Subscription key",
      unique: true,
      index: true,
      required: true,
    },
    {
      name: "customer",
      type: "relationship",
      relationTo: "customers",
      index: true,
      required: true,
    },
    {
      name: "customerEmail",
      type: "email",
      label: "Customer email",
      index: true,
    },
    {
      name: "product",
      type: "relationship",
      relationTo: "products",
      index: true,
      required: true,
    },
    {
      name: "variationWooCommerceId",
      type: "number",
      label: "WooCommerce variation ID",
      index: true,
    },
    {
      name: "name",
      type: "text",
      required: true,
      index: true,
    },
    {
      name: "sku",
      type: "text",
      label: "SKU",
      index: true,
    },
    {
      name: "productSlug",
      type: "text",
      label: "Product slug",
    },
    {
      name: "quantity",
      type: "number",
      required: true,
      min: 1,
    },
    {
      name: "frequency",
      type: "select",
      required: true,
      index: true,
      options: [
        { label: "Weekly", value: "weekly" },
        { label: "Biweekly", value: "biweekly" },
        { label: "Monthly", value: "monthly" },
      ],
    },
    {
      name: "status",
      type: "select",
      required: true,
      index: true,
      defaultValue: "active",
      options: [
        { label: "Active", value: "active" },
        { label: "Paused", value: "paused" },
        { label: "Cancelled", value: "cancelled" },
      ],
    },
    {
      name: "unitPrice",
      type: "number",
      label: "Unit price (after discount)",
    },
    {
      name: "discountPercent",
      type: "number",
      label: "Discount percent",
      defaultValue: 5,
    },
    {
      name: "termsAcceptedAt",
      type: "date",
      label: "Terms accepted at",
    },
    {
      name: "termsVersion",
      type: "text",
      label: "Terms version",
    },
    {
      name: "sourceOrder",
      type: "relationship",
      relationTo: "orders",
      index: true,
    },
    {
      name: "squarePaymentId",
      type: "text",
      label: "Square payment ID",
      index: true,
    },
    {
      name: "startedAt",
      type: "date",
      label: "Started at",
      index: true,
      required: true,
    },
    {
      name: "nextDeliveryAt",
      type: "date",
      label: "Next delivery",
      index: true,
    },
    {
      name: "pausedAt",
      type: "date",
      label: "Paused at",
    },
    {
      name: "cancelledAt",
      type: "date",
      label: "Cancelled at",
    },
  ],
};
