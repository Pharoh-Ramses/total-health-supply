import type { FunctionReference } from "convex/server";

import { internal } from "./convex/_generated/api";

/**
 * Every staff write. The WMS server reaches these only through `/wms/command`
 * with the WMS bearer, after `requireWmsAccess`; the route adds the actor.
 */
export const WMS_COMMANDS = {
  "product.create": internal.skus.createProduct,
  "product.edit": internal.skus.editProduct,
  "product.setListing": internal.skus.setListing,
  "product.archive": internal.skus.archive,
  "product.restore": internal.skus.restore,
  "product.photoUploadUrl": internal.skus.generatePhotoUploadUrl,
  "product.attachPhoto": internal.skus.attachPhoto,
  "product.removePhoto": internal.skus.removePhoto,
  "product.import": internal.skus.importRows,
  "product.setCost": internal.skus.setCost,
  "stock.receive": internal.inventory.postReceipt,
  "stock.correctReceipt": internal.inventory.correctReceipt,
  "stock.setCount": internal.inventory.setCount,
  "order.createManual": internal.fulfillment.createManual,
  "order.confirmPayment": internal.fulfillment.confirmPayment,
  "order.cancel": internal.fulfillment.cancel,
  "order.confirmVoided": internal.fulfillment.confirmVoided,
  "order.markDispatched": internal.fulfillment.markDispatched,
  "order.retrySend": internal.shipstation.retrySend,
  "checkout.retry": internal.fulfillment.retryHeldCheckout,
  "checkout.dismiss": internal.fulfillment.dismissHeldCheckout,
  "purchasing.markOrdered": internal.procurement.markOrdered,
  "purchasing.saveNote": internal.procurement.saveNote,
  "invoice.createDraft": internal.invoices.createDraft,
  "invoice.issue": internal.invoices.issue,
  "client.upsert": internal.clients.upsert,
  "client.setWholesalePrice": internal.clients.setWholesalePrice,
  "client.setPrice": internal.clients.setPrice,
  "client.inviteUser": internal.clients.inviteUser,
  "client.approveUser": internal.clients.approveUser,
  "client.declineUser": internal.clients.declineUser,
  "client.removeUser": internal.clients.removeUser,
  "client.decideMembership": internal.clients.decideMembership,
  "client.setCreditTerms": internal.clients.setCreditTerms,
  "client.license.verify": internal.clients.verifyLicense,
  "client.license.decline": internal.clients.declineLicense,
  "client.license.revoke": internal.clients.revokeLicense,
  "client.license.verifyRenewal": internal.clients.verifyRenewal,
  "client.license.declineRenewal": internal.clients.declineRenewal,
  "client.closePriceRequest": internal.clients.closePriceRequest,
  "client.mergeIntoExisting": internal.clients.mergeIntoExisting,
  "salesperson.save": internal.salespeople.save,
  "salesperson.setActive": internal.salespeople.setActive,
  "user.linkClient": internal.users.linkClient,
  "user.unlinkClient": internal.users.unlinkClient,
  "user.delete": internal.users.remove,
  "qbo.configurePolicy": internal.qboStock.configurePolicy,
  "qbo.releaseBlocked": internal.qboStock.releaseBlocked,
  "qbo.resolveJob": internal.qboStock.resolveJob,
  "sync.woo": internal.syncs.requestWoo,
  "sync.wooOrders": internal.syncs.requestWooOrders,
  "sync.qbo": internal.syncs.requestQbo,
  "storefront.create": internal.storefronts.createConnection,
  "storefront.updateSettings": internal.storefronts.updateSettings,
  "storefront.setCatalogRule": internal.storefronts.setCatalogRule,
  "storefront.setCatalogOverride": internal.storefronts.setCatalogOverride,
  "storefront.setPricingRule": internal.storefronts.setPricingRule,
  "storefront.setSkuPriceOverride": internal.storefronts.setSkuPriceOverride,
  "storefront.createApiKey": internal.clientApi.createKey,
  "storefront.revokeApiKey": internal.clientApi.revokeKey,
  "storefront.updateWebhook": internal.clientApi.updateWebhook,
  "intake.take": internal.intake.take,
  "intake.note": internal.intake.note,
  "intake.close": internal.intake.close,
  "intake.reopen": internal.intake.reopen,
  "intake.saveSettings": internal.intake.saveSettings,
} as const satisfies Record<string, FunctionReference<"mutation", "internal">>;

/** Storefront server writes, reached only through `/storefront/command` with the storefront bearer. */
export const STOREFRONT_COMMANDS = {
  "cart.read": internal.carts.read,
  "cart.write": internal.carts.write,
  "checkout.accept": internal.fulfillment.acceptCheckout,
  "checkout.placeInvoice": internal.fulfillment.placeInvoiceOrder,
  "checkout.placeTerms": internal.fulfillment.placeTermsOrder,
  "shipstation.labels": internal.shipstation.recordLabels,
} as const satisfies Record<string, FunctionReference<"mutation", "internal">>;

export type WmsCommands = typeof WMS_COMMANDS;
export type StorefrontCommands = typeof STOREFRONT_COMMANDS;
