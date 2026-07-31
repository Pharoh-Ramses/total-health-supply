import type { CollectionConfig, Field, FieldHook } from "payload";

import { authenticated } from "./access";

export const addressFields = (): Field[] => [
  { name: "firstName", type: "text", label: "First name" },
  { name: "lastName", type: "text", label: "Last name" },
  { name: "company", type: "text" },
  { name: "address1", type: "text", label: "Address 1" },
  { name: "address2", type: "text", label: "Address 2" },
  { name: "city", type: "text" },
  { name: "state", type: "text" },
  { name: "postcode", type: "text" },
  { name: "country", type: "text" },
  { name: "email", type: "email" },
  { name: "phone", type: "text" },
];

const normalizeMetaDataJsonValue: FieldHook = ({ value }) => {
  if (typeof value !== "string") {
    return value;
  }

  try {
    JSON.parse(value);
    return value;
  } catch {
    return JSON.stringify(value);
  }
};

export const metaDataFields = (): Field[] => [
  { name: "key", type: "text", required: true },
  {
    name: "value",
    type: "json",
    hooks: {
      beforeChange: [normalizeMetaDataJsonValue],
    },
  },
];

export const Customers: CollectionConfig = {
  slug: "customers",
  dbName: "payload_customers",
  labels: {
    singular: "Customer",
    plural: "Customers",
  },
  admin: {
    useAsTitle: "email",
    defaultColumns: [
      "email",
      "displayName",
      "clerkUserId",
      "wooCommerceId",
      "ordersCount",
      "totalSpent",
    ],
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
      label: "WooCommerce customer/user ID",
      unique: true,
      index: true,
      admin: {
        description:
          "Set for WooCommerce imports. Leave empty for customers created from Square checkout.",
      },
    },
    {
      name: "clerkUserId",
      type: "text",
      label: "Clerk user ID",
      unique: true,
      index: true,
      admin: {
        description: "Linked storefront account from Clerk authentication.",
      },
    },
    {
      name: "email",
      type: "email",
      index: true,
    },
    {
      name: "username",
      type: "text",
      index: true,
    },
    { name: "firstName", type: "text", label: "First name" },
    { name: "lastName", type: "text", label: "Last name" },
    {
      name: "displayName",
      type: "text",
      label: "Display name",
      index: true,
    },
    { name: "role", type: "text" },
    {
      name: "dateCreated",
      type: "date",
      label: "WooCommerce date created",
    },
    {
      name: "dateModified",
      type: "date",
      label: "WooCommerce date modified",
    },
    {
      name: "isPayingCustomer",
      type: "checkbox",
      label: "Is paying customer",
      defaultValue: false,
      index: true,
    },
    { name: "ordersCount", type: "number", label: "Orders count" },
    { name: "totalSpent", type: "number", label: "Total spent" },
    {
      name: "billing",
      type: "group",
      fields: addressFields(),
    },
    {
      name: "shipping",
      type: "group",
      fields: addressFields(),
    },
    { name: "avatarUrl", type: "text", label: "Avatar URL" },
    {
      name: "metaData",
      type: "array",
      label: "WooCommerce metadata",
      fields: metaDataFields(),
    },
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
