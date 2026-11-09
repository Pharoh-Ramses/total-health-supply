import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

import { qboAuthorizationFields, qboConnectionFields } from "./lib/qbo/model";
import { qboSavedItemFields, qboSaveFields } from "./lib/qbo/saved";

export const distributionClass = v.union(
  v.literal("otc"),
  v.literal("provider_only"),
  v.literal("unclassified"),
);

export const skuStatus = v.union(
  v.literal("active"),
  v.literal("draft"),
  v.literal("archived"),
);

export const locationKind = v.union(
  v.literal("warehouse"),
  v.literal("qbo"),
  v.literal("virtual"),
);

export const movementType = v.union(
  v.literal("receive"),
  v.literal("reserve"),
  v.literal("release"),
  v.literal("ship"),
  v.literal("adjust"),
);

export const clientStatus = v.union(v.literal("active"), v.literal("paused"));

export const promotionType = v.union(
  v.literal("percent_off"),
  v.literal("amount_off"),
  v.literal("sale_price"),
);

export const fulfillmentStatus = v.union(
  v.literal("received"),
  v.literal("reserved"),
  v.literal("packed"),
  v.literal("shipped"),
  v.literal("cancelled"),
);

export const orderChannel = v.union(
  v.literal("ths"),
  v.literal("manual"),
  v.literal("amazon"),
  v.literal("walmart"),
);

export const paymentStatus = v.union(v.literal("unpaid"), v.literal("paid"));

export const shipstationSyncStatus = v.union(
  v.literal("pending"),
  v.literal("synced"),
  v.literal("failed"),
);

export const procurementStatus = v.union(
  v.literal("open"),
  v.literal("ordered"),
  v.literal("received"),
  v.literal("cancelled"),
);

export const invoiceStatus = v.union(v.literal("draft"), v.literal("issued"));

export const channelKind = v.union(
  v.literal("owned_storefront"),
  v.literal("client_storefront"),
  v.literal("consumer_marketplace"),
  v.literal("undecided"),
);

export const adapterOwner = v.union(
  v.literal("unassigned"),
  v.literal("wms"),
  v.literal("storefront"),
);

export const storefrontAddress = v.object({
  firstName: v.string(),
  lastName: v.string(),
  company: v.optional(v.string()),
  address1: v.string(),
  address2: v.optional(v.string()),
  city: v.string(),
  state: v.string(),
  postcode: v.string(),
  country: v.string(),
  email: v.optional(v.string()),
  phone: v.optional(v.string()),
});

export const storefrontOrderLine = v.object({
  sku: v.string(),
  title: v.string(),
  slug: v.string(),
  quantity: v.number(),
  unitPrice: v.number(),
  lineTotal: v.number(),
  purchaseType: v.union(v.literal("one_time"), v.literal("subscribe")),
  subscriptionFrequency: v.optional(
    v.union(v.literal("weekly"), v.literal("biweekly"), v.literal("monthly")),
  ),
});

export default defineSchema({
  locations: defineTable({
    code: v.string(),
    name: v.string(),
    kind: locationKind,
    isDefault: v.boolean(),
  }).index("by_code", ["code"]),

  skus: defineTable({
    sku: v.string(),
    title: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),
    brand: v.optional(v.string()),
    distributionClass: distributionClass,
    status: skuStatus,
    /** QuickBooks available quantity for this SKU. The order fork reads this until a live QBO lookup exists. */
    qbOnHand: v.optional(v.number()),
    qboItemId: v.optional(v.string()),
    weightOz: v.optional(v.number()),
    imageUrl: v.optional(v.string()),
    wooCommerceId: v.optional(v.number()),
    wooRetailPrice: v.optional(v.number()),
    wooCategoryIds: v.optional(v.array(v.number())),
    mergedWooCommerceIds: v.optional(v.array(v.number())),
    importListIndex: v.optional(v.number()),
  })
    .index("by_sku", ["sku"])
    .index("by_slug", ["slug"])
    .index("by_distribution_class", ["distributionClass"])
    .index("by_brand", ["brand"])
    .index("by_woo_commerce_id", ["wooCommerceId"])
    .index("by_import_list_index", ["importListIndex"]),

  inventoryLevels: defineTable({
    skuId: v.id("skus"),
    locationId: v.id("locations"),
    onHand: v.number(),
    reserved: v.number(),
  })
    .index("by_sku", ["skuId"])
    .index("by_location", ["locationId"])
    .index("by_sku_location", ["skuId", "locationId"]),

  inventoryMovements: defineTable({
    skuId: v.id("skus"),
    locationId: v.id("locations"),
    type: movementType,
    quantity: v.number(),
    note: v.optional(v.string()),
    fulfillmentOrderId: v.optional(v.id("fulfillmentOrders")),
  }).index("by_sku", ["skuId"]),

  clients: defineTable({
    slug: v.string(),
    name: v.string(),
    status: clientStatus,
    contactEmail: v.optional(v.string()),
    listsOtc: v.boolean(),
    listsProviderOnly: v.boolean(),
    packingSlipName: v.optional(v.string()),
    hideSupplierIdentity: v.boolean(),
  }).index("by_slug", ["slug"]),

  storefronts: defineTable({
    slug: v.string(),
    name: v.string(),
    clientId: v.id("clients"),
    status: clientStatus,
    paymentNote: v.optional(v.string()),
    activeListingCount: v.optional(v.number()),
    inStockListingCount: v.optional(v.number()),
    nextListIndex: v.optional(v.number()),
  })
    .index("by_slug", ["slug"])
    .index("by_client", ["clientId"]),

  wholesalePrices: defineTable({
    clientId: v.id("clients"),
    skuId: v.id("skus"),
    unitPrice: v.number(),
  })
    .index("by_client", ["clientId"])
    .index("by_sku", ["skuId"])
    .index("by_client_sku", ["clientId", "skuId"]),

  storefrontListings: defineTable({
    storefrontId: v.id("storefronts"),
    skuId: v.id("skus"),
    sku: v.string(),
    slug: v.string(),
    title: v.string(),
    brand: v.optional(v.string()),
    brandSlug: v.string(),
    imageUrl: v.optional(v.string()),
    distributionClass: distributionClass,
    searchText: v.string(),
    retailPrice: v.number(),
    onHand: v.number(),
    reserved: v.number(),
    available: v.number(),
    inStock: v.boolean(),
    listIndex: v.number(),
    categories: v.array(
      v.object({
        slug: v.string(),
        title: v.string(),
      }),
    ),
    active: v.boolean(),
  })
    .index("by_storefront", ["storefrontId"])
    .index("by_sku", ["skuId"])
    .index("by_storefront_sku", ["storefrontId", "skuId"])
    .index("by_storefront_and_slug", ["storefrontId", "slug"])
    .index("by_storefront_and_active_and_list_index", [
      "storefrontId",
      "active",
      "listIndex",
    ])
    .index("by_storefront_and_active_and_retail_price", [
      "storefrontId",
      "active",
      "retailPrice",
    ])
    .index("by_storefront_and_brand_slug_and_list_index", [
      "storefrontId",
      "brandSlug",
      "listIndex",
    ])
    .index("by_storefront_and_active_and_in_stock_and_list_index", [
      "storefrontId",
      "active",
      "inStock",
      "listIndex",
    ])
    .searchIndex("search_listings", {
      searchField: "searchText",
      filterFields: ["storefrontId", "active"],
    }),

  categories: defineTable({
    slug: v.string(),
    title: v.string(),
    parentId: v.optional(v.id("categories")),
    isRoot: v.boolean(),
    description: v.optional(v.string()),
    wooCommerceId: v.optional(v.number()),
    parentWooCommerceId: v.optional(v.number()),
    productCount: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_parent_id", ["parentId"])
    .index("by_is_root", ["isRoot"])
    .index("by_woo_commerce_id", ["wooCommerceId"]),

  skuCategories: defineTable({
    skuId: v.id("skus"),
    categoryId: v.id("categories"),
    listIndex: v.number(),
  })
    .index("by_sku", ["skuId"])
    .index("by_category_id", ["categoryId"])
    .index("by_sku_id_and_category_id", ["skuId", "categoryId"])
    .index("by_category_id_and_list_index", ["categoryId", "listIndex"]),

  brands: defineTable({
    slug: v.string(),
    title: v.string(),
    wooCommerceId: v.optional(v.number()),
    productCount: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_woo_commerce_id", ["wooCommerceId"]),

  promotions: defineTable({
    storefrontId: v.id("storefronts"),
    name: v.string(),
    headline: v.string(),
    description: v.optional(v.string()),
    type: promotionType,
    percentOff: v.optional(v.number()),
    amountOff: v.optional(v.number()),
    skuId: v.optional(v.id("skus")),
    startsAt: v.number(),
    endsAt: v.optional(v.number()),
    enabled: v.boolean(),
  }).index("by_storefront", ["storefrontId"]),

  fulfillmentOrders: defineTable({
    storefrontId: v.id("storefronts"),
    externalOrderId: v.string(),
    status: fulfillmentStatus,
    shipToName: v.string(),
    shipToAddress1: v.string(),
    shipToAddress2: v.optional(v.string()),
    shipToCity: v.string(),
    shipToState: v.string(),
    shipToPostcode: v.string(),
    shipToCountry: v.string(),
    wholesaleTotal: v.number(),
    packingSlipName: v.optional(v.string()),
    channel: v.optional(orderChannel),
    paymentStatus: v.optional(paymentStatus),
    sellTotal: v.optional(v.number()),
    /** ShipStation API v2 shipment id (`se-…`). */
    shipstationOrderId: v.optional(v.string()),
    shipstationOrderKey: v.optional(v.string()),
    shipstationSync: v.optional(shipstationSyncStatus),
  })
    .index("by_storefront", ["storefrontId"])
    .index("by_storefront_external", ["storefrontId", "externalOrderId"])
    .index("by_status", ["status"])
    .index("by_shipstation_order_key", ["shipstationOrderKey"]),

  fulfillmentLines: defineTable({
    orderId: v.id("fulfillmentOrders"),
    skuId: v.id("skus"),
    quantity: v.number(),
    wholesaleUnitPrice: v.number(),
    /** QuickBooks available quantity observed before this line reserved any of it. */
    qbOnHandAtOrder: v.optional(v.number()),
    shipQty: v.optional(v.number()),
    procureQty: v.optional(v.number()),
    sellUnitPrice: v.optional(v.number()),
  }).index("by_order", ["orderId"]),

  procurementTasks: defineTable({
    orderId: v.id("fulfillmentOrders"),
    lineId: v.id("fulfillmentLines"),
    skuId: v.id("skus"),
    quantity: v.number(),
    status: procurementStatus,
    note: v.optional(v.string()),
  })
    .index("by_order", ["orderId"])
    .index("by_line", ["lineId"])
    .index("by_status", ["status"]),

  customerInvoices: defineTable({
    orderId: v.id("fulfillmentOrders"),
    invoiceNumber: v.optional(v.string()),
    status: invoiceStatus,
    billToName: v.string(),
    billToAddress1: v.optional(v.string()),
    billToAddress2: v.optional(v.string()),
    billToCity: v.optional(v.string()),
    billToState: v.optional(v.string()),
    billToPostcode: v.optional(v.string()),
    billToCountry: v.optional(v.string()),
    shipToName: v.string(),
    shipToAddress1: v.string(),
    shipToAddress2: v.optional(v.string()),
    shipToCity: v.string(),
    shipToState: v.string(),
    shipToPostcode: v.string(),
    shipToCountry: v.string(),
    lines: v.array(
      v.object({
        sku: v.string(),
        title: v.string(),
        quantity: v.number(),
        unitPrice: v.number(),
        lineTotal: v.number(),
      }),
    ),
    total: v.number(),
    issuedAt: v.optional(v.number()),
  })
    .index("by_order", ["orderId"])
    .index("by_invoice_number", ["invoiceNumber"]),

  shipments: defineTable({
    orderId: v.id("fulfillmentOrders"),
    /** ShipStation API v2 label id or fulfillment id (`se-…`). */
    shipstationShipmentId: v.optional(v.string()),
    carrierCode: v.optional(v.string()),
    trackingNumber: v.optional(v.string()),
    shipDate: v.optional(v.string()),
    voided: v.optional(v.boolean()),
  })
    .index("by_order", ["orderId"])
    .index("by_shipstation_shipment", ["shipstationShipmentId"]),

  channelPolicies: defineTable({
    slug: v.string(),
    name: v.string(),
    kind: channelKind,
    listsOtc: v.boolean(),
    listsProviderOnly: v.boolean(),
    adapterOwner: adapterOwner,
    notes: v.optional(v.string()),
  }).index("by_slug", ["slug"]),

  storefrontCustomers: defineTable({
    storefrontId: v.id("storefronts"),
    /** Set when the customer signs in with Clerk. WooCommerce imports have none. */
    clerkUserId: v.optional(v.string()),
    email: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    billing: v.optional(storefrontAddress),
    shipping: v.optional(storefrontAddress),
    ordersCount: v.number(),
    totalSpent: v.number(),
    wooCommerceId: v.optional(v.number()),
  })
    .index("by_storefront_clerk", ["storefrontId", "clerkUserId"])
    .index("by_clerk", ["clerkUserId"])
    .index("by_email", ["email"]),

  storefrontOrders: defineTable({
    storefrontId: v.id("storefronts"),
    customerId: v.id("storefrontCustomers"),
    /** Set for Square checkout. WooCommerce imports have none. */
    clerkUserId: v.optional(v.string()),
    squarePaymentId: v.optional(v.string()),
    orderNumber: v.string(),
    status: v.string(),
    email: v.string(),
    total: v.number(),
    currency: v.string(),
    environment: v.optional(v.union(v.literal("sandbox"), v.literal("live"))),
    receiptUrl: v.optional(v.string()),
    fulfillmentOrderId: v.optional(v.id("fulfillmentOrders")),
    billing: storefrontAddress,
    shipping: storefrontAddress,
    lineItems: v.array(storefrontOrderLine),
    createdAt: v.number(),
    paymentMethodTitle: v.optional(v.string()),
    source: v.optional(v.string()),
    wooCommerceId: v.optional(v.number()),
  })
    .index("by_storefront", ["storefrontId"])
    .index("by_customer", ["customerId"])
    .index("by_clerk", ["clerkUserId"])
    .index("by_square_payment", ["squarePaymentId"]),

  qboBridgeRequests: defineTable({ requestHash: v.string(), expiresAt: v.number() })
    .index("by_hash", ["requestHash"])
    .index("by_expiry", ["expiresAt"]),

  qboAuthorizations: defineTable(qboAuthorizationFields)
    .index("by_state_hash", ["stateHash"])
    .index("by_org", ["orgId"]),

  qboConnections: defineTable(qboConnectionFields).index("by_org", ["orgId"]),

  qboSaves: defineTable(qboSaveFields)
    .index("by_key_status", ["orgId", "environment", "realmId", "status"])
    .index("by_retain", ["retainUntil"]),

  qboSavedItems: defineTable({ saveId: v.id("qboSaves"), ...qboSavedItemFields }).index("by_save_page_position", [
    "saveId",
    "page",
    "position",
  ]),

  qboSaveIdChunks: defineTable({ saveId: v.id("qboSaves"), ordinal: v.number(), ids: v.array(v.string()) }).index(
    "by_save_ordinal",
    ["saveId", "ordinal"],
  ),

  intakeRequests: defineTable({
    attemptId: v.string(),
    digest: v.string(),
    canonical: v.string(),
    kind: v.union(v.literal("contact"), v.literal("quote")),
    notice: v.union(
      v.literal("pending"),
      v.literal("unconfigured"),
      v.literal("sending"),
      v.literal("accepted"),
      v.literal("rejected"),
      v.literal("unknown"),
    ),
    providerStatus: v.optional(v.number()),
    recordedAt: v.number(),
    rateKey: v.string(),
    label: v.string(),
  })
    .index("by_attempt", ["attemptId"])
    .index("by_recorded", ["recordedAt"]),

  intakeBuckets: defineTable({
    rateKey: v.string(),
    windowStart: v.number(),
    count: v.number(),
  }).index("by_rate_key", ["rateKey"]),

  intakeQuota: defineTable({
    key: v.string(),
    count: v.number(),
  }).index("by_key", ["key"]),
});
