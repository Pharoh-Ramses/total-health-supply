import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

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
    qboItemId: v.optional(v.string()),
    weightOz: v.optional(v.number()),
    imageUrl: v.optional(v.string()),
  })
    .index("by_sku", ["sku"])
    .index("by_slug", ["slug"])
    .index("by_distribution_class", ["distributionClass"]),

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
    retailPrice: v.number(),
    active: v.boolean(),
  })
    .index("by_storefront", ["storefrontId"])
    .index("by_sku", ["skuId"])
    .index("by_storefront_sku", ["storefrontId", "skuId"]),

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
  })
    .index("by_storefront", ["storefrontId"])
    .index("by_storefront_external", ["storefrontId", "externalOrderId"])
    .index("by_status", ["status"]),

  fulfillmentLines: defineTable({
    orderId: v.id("fulfillmentOrders"),
    skuId: v.id("skus"),
    quantity: v.number(),
    wholesaleUnitPrice: v.number(),
  }).index("by_order", ["orderId"]),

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
    clerkUserId: v.string(),
    email: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    billing: v.optional(storefrontAddress),
    shipping: v.optional(storefrontAddress),
    ordersCount: v.number(),
    totalSpent: v.number(),
  })
    .index("by_storefront_clerk", ["storefrontId", "clerkUserId"])
    .index("by_clerk", ["clerkUserId"])
    .index("by_email", ["email"]),

  storefrontOrders: defineTable({
    storefrontId: v.id("storefronts"),
    customerId: v.id("storefrontCustomers"),
    clerkUserId: v.string(),
    squarePaymentId: v.string(),
    orderNumber: v.string(),
    status: v.string(),
    email: v.string(),
    total: v.number(),
    currency: v.string(),
    environment: v.union(v.literal("sandbox"), v.literal("live")),
    receiptUrl: v.optional(v.string()),
    fulfillmentOrderId: v.optional(v.id("fulfillmentOrders")),
    billing: storefrontAddress,
    shipping: storefrontAddress,
    lineItems: v.array(storefrontOrderLine),
    createdAt: v.number(),
  })
    .index("by_storefront", ["storefrontId"])
    .index("by_customer", ["customerId"])
    .index("by_clerk", ["clerkUserId"])
    .index("by_square_payment", ["squarePaymentId"]),
});
