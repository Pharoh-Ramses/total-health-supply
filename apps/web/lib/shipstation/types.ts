export type ShipStationWebhookBody = {
  resource_url: string;
  resource_type: string;
};

export type ShipStationTrackingRecord = {
  shipstationShipmentId?: string;
  orderKey?: string;
  orderNumber?: string;
  carrierCode?: string;
  serviceCode?: string;
  trackingNumber?: string;
  shipDate?: string;
  createDate?: string;
  voided: boolean;
};

export const LABEL_CREATED_EVENT = "LABEL_CREATED_V2";
export const FULFILLMENT_SHIPPED_EVENT = "FULFILLMENT_SHIPPED_V2";

export const SKIP_SHIPSTATION_SYNC = "skipShipstationSync";
