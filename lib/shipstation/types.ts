export type ShipStationAddress = {
  name: string;
  company: string | null;
  street1: string | null;
  street2: string | null;
  street3: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  phone: string | null;
  residential: boolean | null;
};

export type ShipStationWeight = {
  value: number;
  units: "ounces" | "pounds" | "grams";
};

export type ShipStationOrderItem = {
  lineItemKey: string | null;
  sku: string | null;
  name: string;
  quantity: number;
  unitPrice: number | null;
  taxAmount?: number | null;
  weight?: ShipStationWeight | null;
  adjustment?: boolean;
};

export type ShipStationCreateOrderRequest = {
  orderNumber: string;
  orderKey: string;
  orderDate: string;
  paymentDate?: string;
  orderStatus: string;
  customerUsername?: string;
  customerEmail?: string;
  billTo: ShipStationAddress;
  shipTo: ShipStationAddress;
  items: ShipStationOrderItem[];
  amountPaid?: number;
  taxAmount?: number;
  shippingAmount?: number;
  customerNotes?: string;
  internalNotes?: string;
  paymentMethod?: string;
  requestedShippingService?: string;
  advancedOptions?: {
    storeId?: number;
    customField1?: string;
    source?: string;
  };
};

export type ShipStationCreateOrderResponse = {
  orderId: number;
  orderNumber?: string;
  orderKey?: string;
  orderStatus?: string;
};

export type ShipStationShipment = {
  shipmentId?: number;
  orderId?: number;
  orderKey?: string | null;
  orderNumber?: string | null;
  createDate?: string | null;
  shipDate?: string | null;
  trackingNumber?: string | null;
  carrierCode?: string | null;
  serviceCode?: string | null;
  voided?: boolean | null;
};

export type ShipStationShipmentList = {
  shipments?: ShipStationShipment[];
  page?: number;
  pages?: number;
};

export type ShipStationWebhookBody = {
  resource_url: string;
  resource_type: string;
};

export const SKIP_SHIPSTATION_SYNC = "skipShipstationSync";
