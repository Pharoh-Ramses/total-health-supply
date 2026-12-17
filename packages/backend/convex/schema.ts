import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

import { cartLine } from "./lib/cartLine";
import { clientCompanyV, clientPriceV, clientSignupV, clientUserLinkStatusV, membershipV, orderStatsV } from "./lib/clients";
import { clientApiScopeV } from "./lib/clientApi";
import { catalogRuleV, convergenceStateV, overrideDecisionV, priceSourceV, pricingRuleV } from "./lib/clientCatalog";
import { distributionClass } from "./lib/domain";
import { licenseV, rxHistoryV } from "./lib/licenses";
import { confirmationStateV, intakeEntryV, intakeWorkV } from "./lib/intakeWork";
import { priceRequestStatusV } from "./lib/members";
import { orderQueueV, storedExceptionV } from "./lib/orders";
import { eligibilityRecordV } from "./lib/payment";
import { qboAuthorizationFields, qboConnectionFields } from "./lib/qbo/model";
import { qboEnvironmentV } from "./lib/qbo/protocol";
import { qboSavedItemFields, qboSaveFields } from "./lib/qbo/saved";
import {
  qboFrozenV,
  qboPolicyChoiceV,
  qboSourceV,
  qboStockStateV,
  qboTargetV,
} from "./lib/qboStock";
import { shipstationJobStateV } from "./lib/shipstation";
import { cardV, cadenceV, linesV, occurrenceStateV, planStateV, quoteV, targetV } from "./lib/recurring";
import { integrationSyncFields } from "./lib/syncState";
import { clientCreditTermsV, invoicePaymentTermsV, orderPaymentTermsV } from "./lib/terms";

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

export const paymentEvidence = v.union(
  v.object({
    kind: v.literal("square"),
    paymentId: v.string(),
    status: v.literal("COMPLETED"),
    at: v.number(),
  }),
  v.object({
    kind: v.literal("staff"),
    actorId: v.string(),
    note: v.string(),
    at: v.number(),
  }),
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
  v.literal("api"),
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

export const intakeKind = v.union(
  v.literal("contact"),
  v.literal("quote"),
  v.literal("individual"),
  v.literal("credit_application"),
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

/** What WooCommerce knows about an imported order beyond the shared storefront order fields. */
export const wooOrderFacts = v.object({
  modifiedAt: v.number(),
  paidAt: v.optional(v.number()),
  completedAt: v.optional(v.number()),
  customerWooId: v.optional(v.number()),
  discountTotal: v.number(),
  shippingTotal: v.number(),
  taxTotal: v.number(),
  refundTotal: v.number(),
  customerNote: v.optional(v.string()),
});

export default defineSchema({
  carts: defineTable({
    idHash: v.string(),
    revision: v.number(),
    expiresAt: v.number(),
    items: v.array(cartLine),
  }).index("by_id_hash", ["idHash"]).index("by_expiry", ["expiresAt"]),

  routinePurchases: defineTable({
    ownerClerkUserId: v.string(), ownerVerifiedEmail: v.string(),
    customerId: v.id("storefrontCustomers"), clientId: v.id("clients"),
    name: v.string(), revision: v.number(), lines: linesV, acceptedQuote: quoteV, cadence: cadenceV,
    firstDate: v.string(), firstAt: v.number(), nextAt: v.number(),
    shipping: storefrontAddress, billing: storefrontAddress, card: cardV, target: targetV,
    maximumCents: v.number(), consentVersion: v.string(), consentAt: v.number(),
    state: planStateV, currentOccurrenceId: v.optional(v.id("routineOccurrences")), createdAt: v.number(),
  }).index("by_owner", ["ownerClerkUserId"]).index("by_customer", ["customerId"]).index("by_due", ["state.kind", "nextAt"]),
  routineOccurrences: defineTable({
    planId: v.id("routinePurchases"), revision: v.number(), dueAt: v.number(),
    quote: quoteV, target: targetV, card: cardV, request: v.string(), reference: v.string(),
    storefrontOrderId: v.id("storefrontOrders"), fulfillmentOrderId: v.id("fulfillmentOrders"),
    state: occurrenceStateV, lastError: v.optional(v.string()), updatedAt: v.number(),
  }).index("by_plan_due", ["planId", "dueAt"]).index("by_reference", ["reference"]).index("by_fulfillment", ["fulfillmentOrderId"]).index("by_state_updated", ["state.kind", "updatedAt"]),
  locations: defineTable({
    code: v.string(),
    name: v.string(),
    kind: locationKind,
    isDefault: v.boolean(),
  }).index("by_code", ["code"]),

  products: defineTable({
    groupKey: v.string(),
    slug: v.string(),
    title: v.string(),
    brand: v.optional(v.string()),
    brandSlug: v.string(),
    description: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    distributionClass: distributionClass,
    status: skuStatus,
    wooParentId: v.optional(v.number()),
    variantCount: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_group_key", ["groupKey"])
    .index("by_slug", ["slug"])
    .index("by_status_title", ["status", "title"])
    .index("by_status_brand_slug", ["status", "brandSlug"])
    .index("by_woo_parent_id", ["wooParentId"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["status"],
    }),

  productCategories: defineTable({
    productId: v.id("products"),
    categoryId: v.id("categories"),
    listIndex: v.number(),
  })
    .index("by_product", ["productId"])
    .index("by_category_id", ["categoryId"])
    .index("by_product_and_category", ["productId", "categoryId"])
    .index("by_category_id_and_list_index", ["categoryId", "listIndex"]),

  storefrontProducts: defineTable({
    storefrontId: v.id("storefronts"),
    productId: v.id("products"),
    slug: v.string(),
    title: v.string(),
    brand: v.optional(v.string()),
    brandSlug: v.string(),
    imageUrl: v.optional(v.string()),
    distributionClass: distributionClass,
    searchText: v.string(),
    categories: v.array(
      v.object({
        slug: v.string(),
        title: v.string(),
      }),
    ),
    active: v.boolean(),
    inStock: v.boolean(),
    variantCount: v.number(),
    minRetailPrice: v.number(),
    maxRetailPrice: v.number(),
    defaultSkuId: v.id("skus"),
    defaultSku: v.string(),
    defaultPackaging: v.optional(v.string()),
    listIndex: v.number(),
  })
    .index("by_storefront_product", ["storefrontId", "productId"])
    .index("by_storefront_slug", ["storefrontId", "slug"])
    .index("by_storefront_active_list_index", [
      "storefrontId",
      "active",
      "listIndex",
    ])
    .index("by_storefront_active_min_price", [
      "storefrontId",
      "active",
      "minRetailPrice",
    ])
    .index("by_storefront_active_max_price", [
      "storefrontId",
      "active",
      "maxRetailPrice",
    ])
    .index("by_storefront_brand_list_index", [
      "storefrontId",
      "brandSlug",
      "listIndex",
    ])
    .index("by_storefront_active_in_stock_list_index", [
      "storefrontId",
      "active",
      "inStock",
      "listIndex",
    ])
    .searchIndex("search_products", {
      searchField: "searchText",
      filterFields: ["storefrontId", "active"],
    }),

  skus: defineTable({
    sku: v.string(),
    title: v.string(),
    slug: v.string(),
    productId: v.optional(v.id("products")),
    variantLabel: v.optional(v.string()),
    wooParentId: v.optional(v.number()),
    gtin: v.optional(v.string()),
    description: v.optional(v.string()),
    brand: v.optional(v.string()),
    distributionClass: distributionClass,
    status: skuStatus,
    /** QuickBooks available quantity for this SKU. The order fork reads this until a live QBO lookup exists. */
    qbOnHand: v.optional(v.number()),
    qboItemId: v.optional(v.string()),
    qboItemCompany: v.optional(
      v.object({
        orgId: v.string(),
        realmId: v.string(),
        environment: v.union(v.literal("sandbox"), v.literal("production")),
      }),
    ),
    weightOz: v.optional(v.number()),
    imageUrl: v.optional(v.string()),
    wooCommerceId: v.optional(v.number()),
    wooRetailPrice: v.optional(v.number()),
    /** What THS pays per unit, as staff last set it. Absent is unknown; zero is a known free unit. No public or shopper read returns it. */
    cost: v.optional(v.number()),
    wooCategoryIds: v.optional(v.array(v.number())),
    mergedWooCommerceIds: v.optional(v.array(v.number())),
    /** False when the WooCommerce sync last saw this product hidden, unpublished, priceless, or trashed. Absent means listed. */
    wooListed: v.optional(v.boolean()),
    importListIndex: v.optional(v.number()),
    lowStockThreshold: v.optional(v.number()),
    photo: v.optional(
      v.object({
        storageId: v.id("_storage"),
        url: v.string(),
        contentType: v.string(),
        size: v.number(),
        uploadedAt: v.number(),
      }),
    ),
    updatedAt: v.optional(v.number()),
  })
    .index("by_sku", ["sku"])
    .index("by_status_sku", ["status", "sku"])
    .index("by_slug", ["slug"])
    .index("by_product", ["productId"])
    .index("by_distribution_class", ["distributionClass"])
    .index("by_brand", ["brand"])
    .index("by_woo_commerce_id", ["wooCommerceId"])
    .index("by_import_list_index", ["importListIndex"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["status"],
    }),

  inventoryLevels: defineTable({
    skuId: v.id("skus"),
    locationId: v.id("locations"),
    onHand: v.number(),
    reserved: v.number(),
    lastPhysicalMovementId: v.optional(v.id("inventoryMovements")),
    /** Free is at or under the product's low-stock threshold. Absent when no threshold is set. */
    low: v.optional(v.boolean()),
  })
    .index("by_sku", ["skuId"])
    .index("by_low", ["low"])
    .index("by_location", ["locationId"])
    .index("by_sku_location", ["skuId", "locationId"])
    .index("by_location_onHand", ["locationId", "onHand"])
    .index("by_location_reserved", ["locationId", "reserved"]),

  inventoryMovements: defineTable({
    skuId: v.id("skus"),
    locationId: v.id("locations"),
    type: movementType,
    quantity: v.number(),
    note: v.optional(v.string()),
    fulfillmentOrderId: v.optional(v.id("fulfillmentOrders")),
    receiptId: v.optional(v.id("receipts")),
    correctionReference: v.optional(v.string()),
    actorId: v.optional(v.string()),
    /** Signed change to on-hand. Absent on legacy rows. */
    delta: v.optional(v.number()),
  })
    .index("by_sku", ["skuId"])
    .index("by_receipt_type", ["receiptId", "type"]),

  receipts: defineTable({
    reference: v.string(),
    digest: v.string(),
    supplier: v.optional(v.string()),
    note: v.optional(v.string()),
    postedBy: v.string(),
    postedAt: v.number(),
    lineCount: v.number(),
    units: v.number(),
    allocations: v.array(
      v.object({
        orderId: v.id("fulfillmentOrders"),
        skuId: v.id("skus"),
        quantity: v.number(),
      }),
    ),
  }).index("by_reference", ["reference"]),

  receiptCorrections: defineTable({
    operationId: v.string(),
    digest: v.string(),
    receiptId: v.id("receipts"),
    actorId: v.string(),
    at: v.number(),
    before: v.object({ onHand: v.number(), reserved: v.number() }),
    after: v.object({ onHand: v.number(), reserved: v.number() }),
    allocations: v.array(
      v.object({
        orderId: v.id("fulfillmentOrders"),
        skuId: v.id("skus"),
        quantity: v.number(),
      }),
    ),
  })
    .index("by_operation", ["operationId"])
    .index("by_receipt", ["receiptId"]),

  receiptLines: defineTable({
    receiptId: v.id("receipts"),
    skuId: v.id("skus"),
    quantity: v.number(),
    /** Absent means the cost is unknown. Zero is a known free unit. */
    unitCost: v.optional(v.number()),
  }).index("by_receipt", ["receiptId"]),

  clients: defineTable({
    slug: v.string(),
    name: v.string(),
    status: clientStatus,
    contactEmail: v.optional(v.string()),
    listsOtc: v.boolean(),
    listsProviderOnly: v.boolean(),
    packingSlipName: v.optional(v.string()),
    hideSupplierIdentity: v.boolean(),
    catalogRule: v.optional(catalogRuleV),
    pricingRule: v.optional(pricingRuleV),
    /** Absent on a client that only runs a storefront. */
    membership: v.optional(membershipV),
    company: v.optional(clientCompanyV),
    orderStats: v.optional(orderStatsV),
    signup: v.optional(clientSignupV),
    /** At most one entry per state. Rx approval is derived from these, never stored. */
    licenses: v.optional(v.array(licenseV)),
    /** When the oldest open Rx request arrived. Written only with `licenses`, so the review queue can find requests by index. */
    rxRequestedAt: v.optional(v.number()),
    rxHistory: v.optional(rxHistoryV),
    /** Staff-managed Net 30 terms and credit limit for this client. */
    creditTerms: v.optional(clientCreditTermsV),
  })
    .index("by_slug", ["slug"])
    .index("by_salesperson", ["signup.salespersonId"])
    .index("by_membership", ["membership.status"])
    .index("by_rx_requested", ["rxRequestedAt"]),

  /** Archived rather than deleted, so a client's attribution survives. */
  salespeople: defineTable({
    name: v.string(),
    email: v.optional(v.string()),
    active: v.boolean(),
  }),

  savedProducts: defineTable({
    clientId: v.id("clients"),
    skuId: v.id("skus"),
    savedAt: v.number(),
    /** Email of the client user who saved it. */
    savedBy: v.string(),
  })
    .index("by_client", ["clientId"])
    .index("by_client_sku", ["clientId", "skuId"]),

  /** At most one open request per client. */
  priceRequests: defineTable({
    clientId: v.id("clients"),
    requestedBy: v.string(),
    requestedAt: v.number(),
    /** The client's saved products when it asked. */
    skuIds: v.array(v.id("skus")),
    status: priceRequestStatusV,
  })
    .index("by_client", ["clientId"])
    .index("by_status", ["status.kind", "requestedAt"]),

  /** Several company strings can share one key, and so one client. */
  clientCompanyNames: defineTable({
    key: v.string(),
    name: v.string(),
    clientId: v.id("clients"),
  })
    .index("by_key", ["key"])
    .index("by_client", ["clientId"]),

  clientPrices: defineTable(clientPriceV)
    .index("by_client", ["clientId"])
    .index("by_client_sku", ["clientId", "skuId"]),

  /** Staff decisions and pending requests, keyed by email. Order history stays on the customer. */
  clientUserLinks: defineTable({
    email: v.string(),
    clientId: v.id("clients"),
    status: clientUserLinkStatusV,
  })
    .index("by_email", ["email"])
    .index("by_client", ["clientId"])
    .index("by_status", ["status.kind"]),

  storefronts: defineTable({
    slug: v.string(),
    name: v.string(),
    clientId: v.id("clients"),
    status: clientStatus,
    paymentNote: v.optional(v.string()),
    activeListingCount: v.optional(v.number()),
    inStockListingCount: v.optional(v.number()),
    nextListIndex: v.optional(v.number()),
    activeProductCount: v.optional(v.number()),
    inStockProductCount: v.optional(v.number()),
    nextProductListIndex: v.optional(v.number()),
    convergenceGeneration: v.optional(v.number()),
    convergenceState: v.optional(convergenceStateV),
    webhookUrl: v.optional(v.string()),
    webhookSecret: v.optional(v.string()),
    webhookEnabled: v.optional(v.boolean()),
  })
    .index("by_slug", ["slug"])
    .index("by_client", ["clientId"]),

  clientApiKeys: defineTable({
    storefrontId: v.id("storefronts"),
    clientId: v.id("clients"),
    label: v.string(),
    prefix: v.string(),
    keyHash: v.string(),
    scopes: v.array(clientApiScopeV),
    createdAt: v.number(),
    createdBy: v.string(),
    lastUsedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
  })
    .index("by_key_hash", ["keyHash"])
    .index("by_storefront", ["storefrontId"]),

  clientWebhookDeliveries: defineTable({
    storefrontId: v.id("storefronts"),
    orderId: v.id("fulfillmentOrders"),
    event: v.literal("order.shipped"),
    url: v.string(),
    payload: v.string(),
    state: v.union(
      v.literal("pending"),
      v.literal("delivered"),
      v.literal("failed"),
    ),
    attempts: v.number(),
    lastStatus: v.optional(v.number()),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_storefront_created", ["storefrontId", "createdAt"])
    .index("by_order_event", ["orderId", "event"]),

  clientCatalogOverrides: defineTable({
    clientId: v.id("clients"),
    targetKind: v.union(v.literal("product"), v.literal("sku")),
    productId: v.optional(v.id("products")),
    skuId: v.optional(v.id("skus")),
    decision: overrideDecisionV,
    updatedAt: v.number(),
    updatedBy: v.optional(v.string()),
  })
    .index("by_client", ["clientId"])
    .index("by_client_product", ["clientId", "productId"])
    .index("by_client_sku", ["clientId", "skuId"]),

  storefrontFacets: defineTable({
    storefrontId: v.id("storefronts"),
    kind: v.union(v.literal("brand"), v.literal("category")),
    slug: v.string(),
    title: v.string(),
    productCount: v.number(),
  })
    .index("by_storefront_kind", ["storefrontId", "kind"])
    .index("by_storefront_kind_slug", ["storefrontId", "kind", "slug"]),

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
    productId: v.optional(v.id("products")),
    variantLabel: v.optional(v.string()),
    sku: v.string(),
    slug: v.string(),
    title: v.string(),
    brand: v.optional(v.string()),
    brandSlug: v.string(),
    imageUrl: v.optional(v.string()),
    distributionClass: distributionClass,
    searchText: v.string(),
    retailPrice: v.number(),
    manualRetailPrice: v.optional(v.number()),
    priceSource: v.optional(priceSourceV),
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
    .index("by_storefront_product", ["storefrontId", "productId"])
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
    groupedProductCount: v.optional(v.number()),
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
    groupedProductCount: v.optional(v.number()),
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
    paidAt: v.optional(v.number()),
    paymentEvidence: v.optional(paymentEvidence),
    /** Set on orders placed on Net 30 terms, which release for fulfillment before payment settles. */
    paymentTerms: v.optional(orderPaymentTermsV),
    exception: v.optional(storedExceptionV),
    dispatchedAt: v.optional(v.number()),
    dispatchedBy: v.optional(v.string()),
    cancelledAt: v.optional(v.number()),
    queue: v.optional(orderQueueV),
  })
    .index("by_storefront", ["storefrontId"])
    .index("by_storefront_external", ["storefrontId", "externalOrderId"])
    .index("by_status", ["status"])
    .index("by_queue", ["queue"])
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
  })
    .index("by_order", ["orderId"])
    .index("by_sku", ["skuId"]),

  procurementTasks: defineTable({
    orderId: v.id("fulfillmentOrders"),
    lineId: v.id("fulfillmentLines"),
    skuId: v.id("skus"),
    quantity: v.number(),
    status: procurementStatus,
    note: v.optional(v.string()),
    receivedQty: v.optional(v.number()),
    /** Queue the counters last saw. Absent on rows created before counting. */
    queue: v.optional(procurementStatus),
  })
    .index("by_order", ["orderId"])
    .index("by_line", ["lineId"])
    .index("by_status", ["status"])
    .index("by_sku_status", ["skuId", "status"])
    .index("by_queue", ["queue"]),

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
    dueDay: v.optional(v.string()),
    dueAt: v.optional(v.number()),
    paymentTerms: v.optional(invoicePaymentTermsV),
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
    state: v.optional(v.union(v.literal("label_created"), v.literal("voided"))),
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
    clientId: v.optional(v.id("clients")),
  })
    .index("by_client", ["clientId"])
    .index("by_storefront_clerk", ["storefrontId", "clerkUserId"])
    .index("by_clerk", ["clerkUserId"])
    .index("by_email", ["email"])
    .index("by_storefront_woo", ["storefrontId", "wooCommerceId"]),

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
    fulfillmentHold: v.optional(
      v.object({ reason: v.string(), detail: v.string(), at: v.number() }),
    ),
    queue: v.optional(v.union(v.literal("held"), v.literal("accepted"))),
    woo: v.optional(wooOrderFacts),
    /** Order number, email, and customer name, for staff search. */
    searchText: v.optional(v.string()),
    clientId: v.optional(v.id("clients")),
    /** The shopper's checkout attempt key on an invoice order, so a repeated submit returns the first order. */
    checkoutAttempt: v.optional(v.string()),
    /** What let a THS checkout through the payment gate. Absent on orders placed before it was kept, and on WooCommerce imports. */
    eligibility: v.optional(eligibilityRecordV),
  })
    .index("by_client_created", ["clientId", "createdAt"])
    .index("by_queue", ["queue"])
    .index("by_checkout_attempt", ["checkoutAttempt"])
    .index("by_fulfillment_order", ["fulfillmentOrderId"])
    .index("by_storefront", ["storefrontId"])
    .index("by_customer", ["customerId"])
    .index("by_customer_created", ["customerId", "createdAt"])
    .index("by_clerk", ["clerkUserId"])
    .index("by_square_payment", ["squarePaymentId"])
    .index("by_woo_commerce_id", ["wooCommerceId"])
    .index("by_source_created", ["source", "createdAt"])
    .index("by_source_status_created", ["source", "status", "createdAt"])
    .searchIndex("search_orders", {
      searchField: "searchText",
      filterFields: ["source", "status"],
    }),

  /** One row per line of a storefront order, so a SKU's sales read by SKU and date. */
  storefrontOrderLines: defineTable({
    orderId: v.id("storefrontOrders"),
    storefrontId: v.id("storefronts"),
    position: v.number(),
    /** Absent when no SKU matched the line. */
    skuId: v.optional(v.id("skus")),
    sku: v.string(),
    title: v.string(),
    quantity: v.number(),
    unitPrice: v.number(),
    lineTotal: v.number(),
    orderedAt: v.number(),
    status: v.string(),
  })
    .index("by_order", ["orderId"])
    .index("by_sku_ordered", ["skuId", "orderedAt"]),

  shipstationJobs: defineTable({
    orderId: v.id("fulfillmentOrders"),
    externalShipmentId: v.string(),
    state: shipstationJobStateV,
    attempts: v.number(),
    updatedAt: v.number(),
  })
    .index("by_order", ["orderId"])
    .index("by_state", ["state.kind"]),

  qboStockJobs: defineTable({
    sourceKey: v.string(),
    source: qboSourceV,
    note: v.string(),
    lines: v.array(v.object({ skuId: v.id("skus"), qtyDiff: v.number() })),
    target: v.optional(qboTargetV),
    frozen: v.optional(qboFrozenV),
    /** Staff-approved fresh request ids so far. Never raised automatically. */
    resends: v.optional(v.number()),
    state: qboStockStateV,
    attempts: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_source_key", ["sourceKey"])
    .index("by_state", ["state.kind"]),

  qboPostingPolicy: defineTable({
    key: v.literal("default"),
    orgId: v.string(),
    environment: qboEnvironmentV,
    realmId: v.string(),
    adjustAccountId: v.string(),
    adjustAccountName: v.optional(v.string()),
    receipt: qboPolicyChoiceV,
    manual: qboPolicyChoiceV,
    dispatch: qboPolicyChoiceV,
    configuredBy: v.string(),
    configuredAt: v.number(),
  }).index("by_key", ["key"]),

  queueCounts: defineTable({ key: v.string(), count: v.number() }).index(
    "by_key",
    ["key"],
  ),

  qboBridgeRequests: defineTable({
    requestHash: v.string(),
    expiresAt: v.number(),
  })
    .index("by_hash", ["requestHash"])
    .index("by_expiry", ["expiresAt"]),

  qboAuthorizations: defineTable(qboAuthorizationFields)
    .index("by_state_hash", ["stateHash"])
    .index("by_org", ["orgId"]),

  qboConnections: defineTable(qboConnectionFields).index("by_org", ["orgId"]),

  qboSaves: defineTable(qboSaveFields)
    .index("by_key_status", ["orgId", "environment", "realmId", "status"])
    .index("by_retain", ["retainUntil"]),

  qboSavedItems: defineTable({
    saveId: v.id("qboSaves"),
    ...qboSavedItemFields,
  }).index("by_save_page_position", ["saveId", "page", "position"]),

  integrationSyncs: defineTable(integrationSyncFields).index("by_source", ["source"]),

  qboSaveIdChunks: defineTable({
    saveId: v.id("qboSaves"),
    ordinal: v.number(),
    ids: v.array(v.string()),
  }).index("by_save_ordinal", ["saveId", "ordinal"]),

  intakeRequests: defineTable({
    attemptId: v.string(),
    digest: v.string(),
    canonical: v.string(),
    kind: intakeKind,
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
    work: v.optional(intakeWorkV),
    email: v.optional(v.string()),
    confirmation: v.optional(confirmationStateV),
  })
    .index("by_attempt", ["attemptId"])
    .index("by_recorded", ["recordedAt"])
    .index("by_kind_recorded", ["kind", "recordedAt"])
    .index("by_stage_recorded", ["work.stage", "recordedAt"])
    .index("by_kind_stage_recorded", ["kind", "work.stage", "recordedAt"])
    .index("by_owner_recorded", ["work.owner", "recordedAt"])
    .index("by_kind_owner_recorded", ["kind", "work.owner", "recordedAt"])
    .index("by_email", ["email", "recordedAt"]),

  intakeEvents: defineTable({
    receiptId: v.id("intakeRequests"),
    at: v.number(),
    by: v.string(),
    entry: intakeEntryV,
  }).index("by_receipt", ["receiptId", "at"]),

  intakeSettings: defineTable({
    kind: intakeKind,
    recipients: v.array(v.string()),
    confirm: v.boolean(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index("by_kind", ["kind"]),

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
