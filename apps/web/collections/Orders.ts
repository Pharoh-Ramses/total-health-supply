import type { ArrayField, CollectionConfig } from "payload";

import { ORDER_STATUS_OPTIONS } from "@/lib/commerce/order-status";
import { syncOrderToShipStationHook } from "@/lib/shipstation/sync-order";

import { authenticated } from "./access";
import { addressFields, metaDataFields } from "./Customers";

/** Keep Woo meta in the DB/API, but never mount JSON array editors in admin. */
function hiddenMetaDataArray(label = "WooCommerce metadata"): ArrayField {
  return {
    name: "metaData",
    type: "array",
    label,
    admin: {
      hidden: true,
      disableListColumn: true,
      disableListFilter: true,
    },
    fields: metaDataFields(),
  };
}

function collapsedArray(
  field: Omit<ArrayField, "type"> & { type?: "array" },
): ArrayField {
  return {
    ...field,
    type: "array",
    admin: {
      initCollapsed: true,
      isSortable: false,
      disableListColumn: true,
      ...field.admin,
    },
  };
}

export const Orders: CollectionConfig = {
  slug: "orders",
  dbName: "payload_orders",
  labels: {
    singular: "Order",
    plural: "Orders",
  },
  admin: {
    useAsTitle: "orderNumber",
    defaultColumns: [
      "orderNumber",
      "status",
      "customerEmail",
      "total",
      "trackingNumber",
      "paymentMethodTitle",
      "dateCreated",
    ],
    group: "Commerce",
    description:
      "Storefront order records. Paid Square orders sync to ShipStation for warehouse label printing. Tracking returns via webhook.",
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: {
    afterChange: [syncOrderToShipStationHook],
  },
  fields: [
    {
      type: "tabs",
      tabs: [
        {
          label: "Overview",
          fields: [
            {
              type: "row",
              fields: [
                {
                  name: "orderNumber",
                  type: "text",
                  label: "Order number",
                  index: true,
                  admin: { width: "33%" },
                },
                {
                  name: "status",
                  type: "select",
                  required: true,
                  index: true,
                  options: [...ORDER_STATUS_OPTIONS],
                  admin: { width: "33%" },
                },
                {
                  name: "currency",
                  type: "text",
                  admin: { width: "33%" },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "customer",
                  type: "relationship",
                  relationTo: "customers",
                  index: true,
                  admin: { width: "50%" },
                },
                {
                  name: "customerEmail",
                  type: "email",
                  label: "Customer email",
                  index: true,
                  admin: { width: "50%" },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "total",
                  type: "number",
                  index: true,
                  admin: { width: "25%" },
                },
                {
                  name: "totalTax",
                  type: "number",
                  label: "Total tax",
                  admin: { width: "25%" },
                },
                {
                  name: "shippingTotal",
                  type: "number",
                  label: "Shipping total",
                  admin: { width: "25%" },
                },
                {
                  name: "discountTotal",
                  type: "number",
                  label: "Discount total",
                  admin: { width: "25%" },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "paymentMethodTitle",
                  type: "text",
                  label: "Payment method",
                  admin: { width: "33%" },
                },
                {
                  name: "transactionId",
                  type: "text",
                  label: "Transaction ID",
                  admin: { width: "33%" },
                },
                {
                  name: "squarePaymentId",
                  type: "text",
                  label: "Square payment ID",
                  unique: true,
                  index: true,
                  admin: {
                    width: "33%",
                    description: "Square Payments API id for checkout orders.",
                  },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "dateCreated",
                  type: "date",
                  label: "Date created",
                  index: true,
                  admin: { width: "25%", date: { displayFormat: "MMM d, yyyy h:mm a" } },
                },
                {
                  name: "datePaid",
                  type: "date",
                  label: "Date paid",
                  admin: { width: "25%", date: { displayFormat: "MMM d, yyyy h:mm a" } },
                },
                {
                  name: "dateCompleted",
                  type: "date",
                  label: "Date completed",
                  admin: { width: "25%", date: { displayFormat: "MMM d, yyyy h:mm a" } },
                },
                {
                  name: "dateModified",
                  type: "date",
                  label: "Date modified",
                  admin: { width: "25%", date: { displayFormat: "MMM d, yyyy h:mm a" } },
                },
              ],
            },
            {
              name: "customerNote",
              type: "textarea",
              label: "Customer note",
              admin: { rows: 3 },
            },
            {
              name: "createdVia",
              type: "text",
              label: "Created via",
              admin: { position: "sidebar" },
            },
            {
              name: "paymentMethod",
              type: "text",
              label: "Payment method code",
              admin: { position: "sidebar" },
            },
            {
              name: "importedAt",
              type: "date",
              label: "Imported at",
              admin: { position: "sidebar", readOnly: true },
            },
            {
              name: "lastSyncedAt",
              type: "date",
              label: "Last synced at",
              admin: { position: "sidebar", readOnly: true },
            },
          ],
        },
        {
          label: "Line items",
          fields: [
            collapsedArray({
              name: "lineItems",
              label: "Line items",
              labels: {
                singular: "Line item",
                plural: "Line items",
              },
              admin: {
                initCollapsed: true,
                isSortable: false,
                description:
                  "Rows start collapsed. Woo line-item metadata is stored but hidden here.",
              },
              fields: [
                {
                  name: "name",
                  type: "text",
                  required: true,
                },
                {
                  type: "row",
                  fields: [
                    {
                      name: "sku",
                      type: "text",
                      label: "SKU",
                      index: true,
                      admin: { width: "40%" },
                    },
                    {
                      name: "quantity",
                      type: "number",
                      required: true,
                      admin: { width: "20%" },
                    },
                    {
                      name: "price",
                      type: "number",
                      admin: { width: "20%" },
                    },
                    {
                      name: "total",
                      type: "number",
                      admin: { width: "20%" },
                    },
                  ],
                },
                {
                  name: "product",
                  type: "relationship",
                  relationTo: "products",
                  admin: {
                    allowCreate: false,
                    allowEdit: false,
                    appearance: "select",
                    description: "Linked catalog product (optional).",
                  },
                },
                {
                  type: "collapsible",
                  label: "Line details",
                  admin: { initCollapsed: true },
                  fields: [
                    {
                      type: "row",
                      fields: [
                        {
                          name: "subtotal",
                          type: "number",
                          admin: { width: "50%" },
                        },
                        {
                          name: "subtotalTax",
                          type: "number",
                          label: "Subtotal tax",
                          admin: { width: "50%" },
                        },
                      ],
                    },
                    {
                      type: "row",
                      fields: [
                        {
                          name: "totalTax",
                          type: "number",
                          label: "Total tax",
                          admin: { width: "50%" },
                        },
                        {
                          name: "taxClass",
                          type: "text",
                          label: "Tax class",
                          admin: { width: "50%" },
                        },
                      ],
                    },
                    {
                      type: "row",
                      fields: [
                        {
                          name: "wooCommerceLineItemId",
                          type: "number",
                          label: "WooCommerce line item ID",
                          admin: { width: "33%", readOnly: true },
                        },
                        {
                          name: "productWooCommerceId",
                          type: "number",
                          label: "WooCommerce product ID",
                          index: true,
                          admin: { width: "33%", readOnly: true },
                        },
                        {
                          name: "variationWooCommerceId",
                          type: "number",
                          label: "WooCommerce variation ID",
                          admin: { width: "33%", readOnly: true },
                        },
                      ],
                    },
                  ],
                },
                hiddenMetaDataArray(),
              ],
            }),
          ],
        },
        {
          label: "Addresses",
          fields: [
            {
              name: "billing",
              type: "group",
              admin: { hideGutter: true },
              fields: addressFields(),
            },
            {
              name: "shipping",
              type: "group",
              admin: { hideGutter: true },
              fields: addressFields(),
            },
          ],
        },
        {
          label: "Fulfillment",
          fields: [
            {
              type: "row",
              fields: [
                {
                  name: "trackingNumber",
                  type: "text",
                  label: "Tracking number",
                  index: true,
                  admin: { width: "33%" },
                },
                {
                  name: "carrier",
                  type: "text",
                  label: "Carrier",
                  admin: { width: "33%" },
                },
                {
                  name: "serviceCode",
                  type: "text",
                  label: "Service",
                  admin: { width: "33%" },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "trackingUrl",
                  type: "text",
                  label: "Tracking URL",
                  admin: { width: "50%" },
                },
                {
                  name: "shippedAt",
                  type: "date",
                  label: "Shipped at",
                  admin: {
                    width: "50%",
                    date: { displayFormat: "MMM d, yyyy h:mm a" },
                  },
                },
              ],
            },
            {
              name: "shipments",
              type: "array",
              label: "Shipments",
              labels: { singular: "Shipment", plural: "Shipments" },
              admin: {
                description: "Filled from ShipStation when a label is printed.",
                initCollapsed: true,
              },
              fields: [
                {
                  name: "trackingNumber",
                  type: "text",
                  required: true,
                  label: "Tracking number",
                },
                {
                  type: "row",
                  fields: [
                    {
                      name: "carrier",
                      type: "text",
                      admin: { width: "33%" },
                    },
                    {
                      name: "serviceCode",
                      type: "text",
                      label: "Service",
                      admin: { width: "33%" },
                    },
                    {
                      name: "shipstationShipmentId",
                      type: "number",
                      label: "ShipStation shipment ID",
                      admin: { width: "33%", readOnly: true },
                    },
                  ],
                },
                {
                  type: "row",
                  fields: [
                    {
                      name: "trackingUrl",
                      type: "text",
                      label: "Tracking URL",
                      admin: { width: "50%" },
                    },
                    {
                      name: "shippedAt",
                      type: "date",
                      label: "Shipped at",
                      admin: {
                        width: "50%",
                        date: { displayFormat: "MMM d, yyyy h:mm a" },
                      },
                    },
                  ],
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "shipstationOrderId",
                  type: "number",
                  label: "ShipStation order ID",
                  unique: true,
                  index: true,
                  admin: {
                    width: "33%",
                    readOnly: true,
                    description: "Assigned when the order is pushed to ShipStation.",
                  },
                },
                {
                  name: "shipstationSyncedAt",
                  type: "date",
                  label: "ShipStation synced at",
                  admin: {
                    width: "33%",
                    readOnly: true,
                    date: { displayFormat: "MMM d, yyyy h:mm a" },
                  },
                },
                {
                  name: "shipstationSyncError",
                  type: "textarea",
                  label: "ShipStation sync error",
                  admin: {
                    width: "33%",
                    readOnly: true,
                    description:
                      "Save the order to retry a failed sync. Warehouse prints labels in ShipStation.",
                  },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "shippingTax",
                  type: "number",
                  label: "Shipping tax",
                  admin: { width: "33%" },
                },
                {
                  name: "discountTax",
                  type: "number",
                  label: "Discount tax",
                  admin: { width: "33%" },
                },
                {
                  name: "cartTax",
                  type: "number",
                  label: "Cart tax",
                  admin: { width: "33%" },
                },
              ],
            },
            collapsedArray({
              name: "shippingLines",
              label: "Shipping lines",
              labels: { singular: "Shipping line", plural: "Shipping lines" },
              fields: [
                { name: "methodTitle", type: "text", label: "Method title" },
                {
                  type: "row",
                  fields: [
                    {
                      name: "methodId",
                      type: "text",
                      label: "Method ID",
                      admin: { width: "50%" },
                    },
                    {
                      name: "total",
                      type: "number",
                      admin: { width: "25%" },
                    },
                    {
                      name: "totalTax",
                      type: "number",
                      label: "Total tax",
                      admin: { width: "25%" },
                    },
                  ],
                },
                {
                  name: "wooCommerceId",
                  type: "number",
                  label: "WooCommerce ID",
                  admin: { readOnly: true },
                },
                {
                  name: "instanceId",
                  type: "text",
                  label: "Instance ID",
                  admin: { readOnly: true },
                },
                hiddenMetaDataArray(),
              ],
            }),
            collapsedArray({
              name: "taxLines",
              label: "Tax lines",
              labels: { singular: "Tax line", plural: "Tax lines" },
              fields: [
                { name: "label", type: "text" },
                {
                  type: "row",
                  fields: [
                    {
                      name: "taxTotal",
                      type: "number",
                      label: "Tax total",
                      admin: { width: "50%" },
                    },
                    {
                      name: "shippingTaxTotal",
                      type: "number",
                      label: "Shipping tax total",
                      admin: { width: "50%" },
                    },
                  ],
                },
                {
                  name: "rateCode",
                  type: "text",
                  label: "Rate code",
                  admin: { readOnly: true },
                },
                {
                  name: "wooCommerceId",
                  type: "number",
                  label: "WooCommerce ID",
                  admin: { readOnly: true },
                },
                {
                  name: "rateWooCommerceId",
                  type: "number",
                  label: "Rate WooCommerce ID",
                  admin: { readOnly: true },
                },
                {
                  name: "compound",
                  type: "checkbox",
                  defaultValue: false,
                },
                hiddenMetaDataArray(),
              ],
            }),
            collapsedArray({
              name: "feeLines",
              label: "Fee lines",
              labels: { singular: "Fee line", plural: "Fee lines" },
              fields: [
                { name: "name", type: "text" },
                {
                  type: "row",
                  fields: [
                    { name: "total", type: "number", admin: { width: "50%" } },
                    {
                      name: "totalTax",
                      type: "number",
                      label: "Total tax",
                      admin: { width: "50%" },
                    },
                  ],
                },
                {
                  name: "wooCommerceId",
                  type: "number",
                  label: "WooCommerce ID",
                  admin: { readOnly: true },
                },
                {
                  name: "taxClass",
                  type: "text",
                  label: "Tax class",
                  admin: { readOnly: true },
                },
                {
                  name: "taxStatus",
                  type: "text",
                  label: "Tax status",
                  admin: { readOnly: true },
                },
                hiddenMetaDataArray(),
              ],
            }),
            collapsedArray({
              name: "couponLines",
              label: "Coupon lines",
              labels: { singular: "Coupon", plural: "Coupons" },
              fields: [
                { name: "code", type: "text" },
                {
                  type: "row",
                  fields: [
                    {
                      name: "discount",
                      type: "number",
                      admin: { width: "50%" },
                    },
                    {
                      name: "discountTax",
                      type: "number",
                      label: "Discount tax",
                      admin: { width: "50%" },
                    },
                  ],
                },
                {
                  name: "wooCommerceId",
                  type: "number",
                  label: "WooCommerce ID",
                  admin: { readOnly: true },
                },
                hiddenMetaDataArray(),
              ],
            }),
            collapsedArray({
              name: "refunds",
              label: "Refunds",
              labels: { singular: "Refund", plural: "Refunds" },
              fields: [
                { name: "reason", type: "text" },
                { name: "total", type: "number" },
                {
                  name: "wooCommerceId",
                  type: "number",
                  label: "WooCommerce refund ID",
                  admin: { readOnly: true },
                },
              ],
            }),
          ],
        },
        {
          label: "Legacy import",
          description:
            "WooCommerce IDs and sync fields. Raw plugin metadata stays in the database but is hidden from this form.",
          fields: [
            {
              type: "row",
              fields: [
                {
                  name: "wooCommerceId",
                  type: "number",
                  label: "WooCommerce order ID",
                  unique: true,
                  index: true,
                  admin: {
                    width: "50%",
                    description:
                      "Set for WooCommerce imports. Leave empty for Square/native orders.",
                  },
                },
                {
                  name: "customerWooCommerceId",
                  type: "number",
                  label: "WooCommerce customer/user ID",
                  index: true,
                  admin: { width: "50%", readOnly: true },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "orderKey",
                  type: "text",
                  label: "Order key",
                  admin: { width: "50%", readOnly: true },
                },
                {
                  name: "version",
                  type: "text",
                  admin: { width: "25%", readOnly: true },
                },
                {
                  name: "pricesIncludeTax",
                  type: "checkbox",
                  label: "Prices include tax",
                  defaultValue: false,
                  admin: { width: "25%" },
                },
              ],
            },
            {
              name: "customerIpAddress",
              type: "text",
              label: "Customer IP address",
              admin: { readOnly: true },
            },
            {
              name: "customerUserAgent",
              type: "textarea",
              label: "Customer user agent",
              admin: { readOnly: true, rows: 2 },
            },
            hiddenMetaDataArray("Order metadata (hidden)"),
          ],
        },
      ],
    },
  ],
};
