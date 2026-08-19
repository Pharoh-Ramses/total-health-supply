import type { CollectionConfig } from "payload";

import { authenticated } from "./access";
import { metaDataFields } from "./Customers";

export const Members: CollectionConfig = {
  slug: "members",
  dbName: "payload_members",
  labels: {
    singular: "Member",
    plural: "Members",
  },
  admin: {
    useAsTitle: "wooCommerceId",
    defaultColumns: ["wooCommerceId", "customer", "planName", "status", "startDate", "endDate"],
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
      name: "wooCommerceId",
      type: "number",
      label: "WooCommerce membership/member ID",
      unique: true,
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
      label: "WooCommerce customer ID",
      index: true,
    },
    {
      name: "userWooCommerceId",
      type: "number",
      label: "WordPress user ID",
      index: true,
    },
    {
      name: "plan",
      type: "relationship",
      relationTo: "membership-plans",
      index: true,
    },
    {
      name: "planWooCommerceId",
      type: "number",
      label: "WooCommerce plan ID",
      index: true,
    },
    { name: "planName", type: "text", label: "Plan name", index: true },
    { name: "status", type: "text", index: true },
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
    },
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
    { name: "dateCreated", type: "date", label: "Date created" },
    { name: "dateModified", type: "date", label: "Date modified" },
    { name: "startDate", type: "date", label: "Start date", index: true },
    { name: "endDate", type: "date", label: "End date", index: true },
    { name: "pausedDate", type: "date", label: "Paused date" },
    { name: "cancelledDate", type: "date", label: "Cancelled date" },
    {
      name: "metaData",
      type: "array",
      label: "WooCommerce metadata",
      fields: metaDataFields(),
    },
    { name: "rawData", type: "json", label: "Raw WooCommerce data" },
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
