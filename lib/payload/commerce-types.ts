import type { StockStatus } from "./types";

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
};

export type PortalOrderSummary = {
  id: string;
  orderNumber: string | null;
  status: string;
  dateCreated: string | null;
  total: number | null;
  itemCount: number;
  lineItems: PortalOrderLineItem[];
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
