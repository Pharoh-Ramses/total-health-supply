export * from "./enums";
export * from "./products";
export * from "./inventory";
export * from "./customers";
export * from "./orders";
export * from "./fulfillment";
export * from "./webhooks";

import { relations } from "drizzle-orm";
import { customers } from "./customers";
import { fulfillmentItems, fulfillments } from "./fulfillment";
import { inventoryItems, inventoryMovements } from "./inventory";
import { orderItems, orders } from "./orders";
import { products } from "./products";

export const productsRelations = relations(products, ({ one, many }) => ({
  inventoryItem: one(inventoryItems, {
    fields: [products.id],
    references: [inventoryItems.productId],
  }),
  orderItems: many(orderItems),
}));

export const inventoryItemsRelations = relations(
  inventoryItems,
  ({ one, many }) => ({
    product: one(products, {
      fields: [inventoryItems.productId],
      references: [products.id],
    }),
    movements: many(inventoryMovements),
  }),
);

export const inventoryMovementsRelations = relations(
  inventoryMovements,
  ({ one }) => ({
    inventoryItem: one(inventoryItems, {
      fields: [inventoryMovements.inventoryItemId],
      references: [inventoryItems.id],
    }),
  }),
);

export const customersRelations = relations(customers, ({ many }) => ({
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  items: many(orderItems),
  fulfillments: many(fulfillments),
}));

export const orderItemsRelations = relations(orderItems, ({ one, many }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
  fulfillmentItems: many(fulfillmentItems),
}));

export const fulfillmentsRelations = relations(
  fulfillments,
  ({ one, many }) => ({
    order: one(orders, {
      fields: [fulfillments.orderId],
      references: [orders.id],
    }),
    items: many(fulfillmentItems),
  }),
);

export const fulfillmentItemsRelations = relations(
  fulfillmentItems,
  ({ one }) => ({
    fulfillment: one(fulfillments, {
      fields: [fulfillmentItems.fulfillmentId],
      references: [fulfillments.id],
    }),
    orderItem: one(orderItems, {
      fields: [fulfillmentItems.orderItemId],
      references: [orderItems.id],
    }),
  }),
);