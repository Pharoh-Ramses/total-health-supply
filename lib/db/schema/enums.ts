import { pgEnum } from "drizzle-orm/pg-core";

export const orderStatusEnum = pgEnum("order_status", [
  "pending_payment",
  "paid",
  "processing",
  "partially_shipped",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
]);

export const fulfillmentStatusEnum = pgEnum("fulfillment_status", [
  "pending",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
]);

export const inventoryMovementTypeEnum = pgEnum("inventory_movement_type", [
  "sale",
  "restock",
  "adjustment",
  "reservation",
  "release",
]);

export const membershipStatusEnum = pgEnum("membership_status", [
  "active",
  "trialing",
  "past_due",
  "cancelled",
  "inactive",
]);