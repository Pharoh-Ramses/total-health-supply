import type { StockStatus } from "@/lib/catalog/types";

export type PortalAddress = {
  firstName: string | null;
  lastName: string | null;
  company: string | null;
  address1: string | null;
  address2: string | null;
  city: string | null;
  state: string | null;
  postcode: string | null;
  country: string | null;
  email: string | null;
  phone: string | null;
};

export type PortalCustomer = {
  id: string;
  email: string | null;
  displayName: string | null;
  firstName: string | null;
  lastName: string | null;
  ordersCount: number;
  totalSpent: number;
  billing: PortalAddress | null;
  shipping: PortalAddress | null;
};

export type PortalOrderLineItem = {
  id: string;
  name: string;
  sku: string | null;
  quantity: number;
  total: number | null;
  price: number | null;
  productId: string | null;
  productSlug: string | null;
  productType: string | null;
  variationWooCommerceId: number | null;
  canReorder: boolean;
  purchaseType: "one_time" | "subscribe" | null;
  subscriptionFrequency: "weekly" | "biweekly" | "monthly" | null;
};

export type PortalOrderSummary = {
  id: string;
  orderNumber: string | null;
  status: string;
  dateCreated: string | null;
  total: number | null;
  itemCount: number;
  lineItems: PortalOrderLineItem[];
  paymentMethodTitle: string | null;
  createdVia: string | null;
  /** Normalized source for unified history badges. */
  source: "square" | "square_sandbox" | "woocommerce" | "other";
  trackingNumber: string | null;
  trackingUrl: string | null;
};

export type PortalShipment = {
  trackingNumber: string;
  trackingUrl: string | null;
  carrier: string | null;
  shippedAt: string | null;
};

export type PortalOrderDetail = PortalOrderSummary & {
  currency: string | null;
  subtotal: number | null;
  shippingTotal: number | null;
  totalTax: number | null;
  paymentMethodTitle: string | null;
  customerNote: string | null;
  billing: PortalAddress | null;
  shipping: PortalAddress | null;
  shipments: PortalShipment[];
  carrier: string | null;
  shippedAt: string | null;
};

export type PortalPurchase = {
  id: string;
  name: string;
  sku: string | null;
  quantity: number;
  total: number | null;
  datePurchased: string | null;
  orderId: string | null;
  orderNumber: string | null;
  productId: string | null;
  productSlug: string | null;
  productType: string | null;
  variationWooCommerceId: number | null;
  stockStatus: StockStatus | null;
  canReorder: boolean;
};

export type PortalMembership = {
  id: string;
  planName: string | null;
  status: string | null;
  startDate: string | null;
  endDate: string | null;
};

export type PortalSubscription = {
  id: string;
  name: string;
  sku: string | null;
  productSlug: string | null;
  quantity: number;
  frequency: "weekly" | "biweekly" | "monthly";
  status: "active" | "paused" | "cancelled";
  unitPrice: number | null;
  discountPercent: number | null;
  startedAt: string | null;
  nextDeliveryAt: string | null;
  pausedAt: string | null;
  cancelledAt: string | null;
};

export type PortalPurchasePattern = {
  key: string;
  productId: string | null;
  productSlug: string | null;
  name: string;
  sku: string | null;
  variationWooCommerceId: number | null;
  timesOrdered: number;
  totalQuantity: number;
  averageQuantity: number;
  lastOrderedAt: string | null;
  firstOrderedAt: string | null;
  lastPurchaseId: string | null;
  medianDaysBetween: number | null;
  suggestedFrequency: "weekly" | "biweekly" | "monthly" | null;
  canReorder: boolean;
  totalSpent: number;
};

export type PortalAccountInsights = {
  orderCount: number;
  purchaseCount: number;
  uniqueProducts: number;
  spentLast90Days: number;
  ordersLast90Days: number;
  topPatterns: PortalPurchasePattern[];
  suggestedRestocks: PortalPurchasePattern[];
};
