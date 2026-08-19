export interface WooExportMetaData {
  key: string;
  value: unknown;
}

export interface WooExportAddress {
  firstName?: string;
  lastName?: string;
  company?: string;
  address1?: string;
  address2?: string;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
  email?: string;
  phone?: string;
}

export interface WooExportUser {
  wooCommerceId: number;
  email: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  role?: string;
  dateCreated?: string | null;
  dateModified?: string | null;
  isPayingCustomer: boolean;
  ordersCount?: number;
  totalSpent?: number | null;
  billing: WooExportAddress;
  shipping: WooExportAddress;
  avatarUrl?: string;
  metaData: WooExportMetaData[];
}

export interface WooExportOrderLineItem {
  wooCommerceLineItemId: number;
  name: string;
  sku?: string;
  productWooCommerceId: number | null;
  variationWooCommerceId: number | null;
  quantity: number;
  subtotal: number | null;
  subtotalTax: number | null;
  total: number | null;
  totalTax: number | null;
  price: number | null;
  taxClass?: string;
  metaData: WooExportMetaData[];
}

export interface WooExportOrderTaxLine {
  wooCommerceId: number;
  rateCode?: string;
  rateWooCommerceId?: number;
  label?: string;
  compound?: boolean;
  taxTotal: number | null;
  shippingTaxTotal: number | null;
  metaData: WooExportMetaData[];
}

export interface WooExportOrderShippingLine {
  wooCommerceId: number;
  methodTitle?: string;
  methodId?: string;
  instanceId?: string;
  total: number | null;
  totalTax: number | null;
  metaData: WooExportMetaData[];
}

export interface WooExportOrderFeeLine {
  wooCommerceId: number;
  name?: string;
  taxClass?: string;
  taxStatus?: string;
  total: number | null;
  totalTax: number | null;
  metaData: WooExportMetaData[];
}

export interface WooExportOrderCouponLine {
  wooCommerceId: number;
  code?: string;
  discount: number | null;
  discountTax: number | null;
  metaData: WooExportMetaData[];
}

export interface WooExportOrderRefund {
  wooCommerceId: number;
  reason?: string;
  total: number | null;
}

export interface WooExportOrder {
  wooCommerceId: number;
  orderNumber?: string;
  orderKey?: string;
  createdVia?: string;
  status: string;
  currency?: string;
  version?: string;
  pricesIncludeTax: boolean;
  dateCreated?: string | null;
  dateModified?: string | null;
  datePaid?: string | null;
  dateCompleted?: string | null;
  discountTotal: number | null;
  discountTax: number | null;
  shippingTotal: number | null;
  shippingTax: number | null;
  cartTax: number | null;
  total: number | null;
  totalTax: number | null;
  customerWooCommerceId: number | null;
  customerEmail?: string;
  customerIpAddress?: string;
  customerUserAgent?: string;
  customerNote?: string;
  paymentMethod?: string;
  paymentMethodTitle?: string;
  transactionId?: string;
  billing: WooExportAddress;
  shipping: WooExportAddress;
  lineItems: WooExportOrderLineItem[];
  taxLines: WooExportOrderTaxLine[];
  shippingLines: WooExportOrderShippingLine[];
  feeLines: WooExportOrderFeeLine[];
  couponLines: WooExportOrderCouponLine[];
  refunds: WooExportOrderRefund[];
  metaData: WooExportMetaData[];
}

export interface WooExportMembershipPlan {
  wooCommerceId: number;
  name: string;
  slug?: string;
  status?: string;
  accessMethod?: string;
  metaData: WooExportMetaData[];
  rawData: unknown;
}

export interface WooExportMember {
  wooCommerceId: number;
  customerWooCommerceId: number | null;
  userWooCommerceId: number | null;
  planWooCommerceId: number | null;
  planName?: string;
  status?: string;
  orderWooCommerceId: number | null;
  productWooCommerceId: number | null;
  dateCreated?: string | null;
  dateModified?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  pausedDate?: string | null;
  cancelledDate?: string | null;
  metaData: WooExportMetaData[];
  rawData: unknown;
}

export interface WooExportPurchase {
  purchaseKey: string;
  orderWooCommerceId: number;
  orderNumber?: string;
  lineItemWooCommerceId: number;
  customerWooCommerceId: number | null;
  customerEmail?: string;
  datePurchased?: string | null;
  orderStatus: string;
  productWooCommerceId: number | null;
  variationWooCommerceId: number | null;
  name: string;
  sku?: string;
  quantity: number;
  subtotal: number | null;
  total: number | null;
  totalTax: number | null;
  price: number | null;
}

export interface WooCommerceCommerceExport {
  exportedAt: string;
  siteUrl: string;
  totals: {
    users: number;
    orders: number;
    purchases: number;
    members: number;
    membershipPlans: number;
  };
  users: WooExportUser[];
  orders: WooExportOrder[];
  purchases: WooExportPurchase[];
  members: WooExportMember[];
  membershipPlans: WooExportMembershipPlan[];
}
