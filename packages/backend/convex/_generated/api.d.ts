/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as carts from "../carts.js";
import type * as categories from "../categories.js";
import type * as channels from "../channels.js";
import type * as clientApi from "../clientApi.js";
import type * as clients from "../clients.js";
import type * as commerce from "../commerce.js";
import type * as crons from "../crons.js";
import type * as formSubmissions from "../formSubmissions.js";
import type * as fulfillment from "../fulfillment.js";
import type * as http from "../http.js";
import type * as importWoo from "../importWoo.js";
import type * as intake from "../intake.js";
import type * as intakePayload from "../intakePayload.js";
import type * as inventory from "../inventory.js";
import type * as invoices from "../invoices.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_cartLine from "../lib/cartLine.js";
import type * as lib_catalog from "../lib/catalog.js";
import type * as lib_catalogQuery from "../lib/catalogQuery.js";
import type * as lib_clientApi from "../lib/clientApi.js";
import type * as lib_clientCatalog from "../lib/clientCatalog.js";
import type * as lib_clients from "../lib/clients.js";
import type * as lib_command from "../lib/command.js";
import type * as lib_domain from "../lib/domain.js";
import type * as lib_intakeWork from "../lib/intakeWork.js";
import type * as lib_licenses from "../lib/licenses.js";
import type * as lib_listings from "../lib/listings.js";
import type * as lib_memberMail from "../lib/memberMail.js";
import type * as lib_members from "../lib/members.js";
import type * as lib_orderFlow from "../lib/orderFlow.js";
import type * as lib_orderHistory from "../lib/orderHistory.js";
import type * as lib_orderLines from "../lib/orderLines.js";
import type * as lib_orderStatus from "../lib/orderStatus.js";
import type * as lib_orders from "../lib/orders.js";
import type * as lib_payment from "../lib/payment.js";
import type * as lib_productGrouping from "../lib/productGrouping.js";
import type * as lib_products from "../lib/products.js";
import type * as lib_qbo_collect from "../lib/qbo/collect.js";
import type * as lib_qbo_comparison from "../lib/qbo/comparison.js";
import type * as lib_qbo_intuit from "../lib/qbo/intuit.js";
import type * as lib_qbo_model from "../lib/qbo/model.js";
import type * as lib_qbo_protocol from "../lib/qbo/protocol.js";
import type * as lib_qbo_saved from "../lib/qbo/saved.js";
import type * as lib_qbo_vault from "../lib/qbo/vault.js";
import type * as lib_qboJobs from "../lib/qboJobs.js";
import type * as lib_qboStock from "../lib/qboStock.js";
import type * as lib_queues from "../lib/queues.js";
import type * as lib_recurring from "../lib/recurring.js";
import type * as lib_recurringSquare from "../lib/recurringSquare.js";
import type * as lib_sameValue from "../lib/sameValue.js";
import type * as lib_sendgrid from "../lib/sendgrid.js";
import type * as lib_shipstation from "../lib/shipstation.js";
import type * as lib_shipstationJobs from "../lib/shipstationJobs.js";
import type * as lib_skuSearch from "../lib/skuSearch.js";
import type * as lib_stock from "../lib/stock.js";
import type * as lib_syncState from "../lib/syncState.js";
import type * as lib_terms from "../lib/terms.js";
import type * as lib_termsLedger from "../lib/termsLedger.js";
import type * as lib_tigris from "../lib/tigris.js";
import type * as lib_woo from "../lib/woo.js";
import type * as licenseDocuments from "../licenseDocuments.js";
import type * as memberMail from "../memberMail.js";
import type * as members from "../members.js";
import type * as migrations from "../migrations.js";
import type * as openingStock from "../openingStock.js";
import type * as overview from "../overview.js";
import type * as procurement from "../procurement.js";
import type * as promotions from "../promotions.js";
import type * as qbo from "../qbo.js";
import type * as qboBridge from "../qboBridge.js";
import type * as qboCatalog from "../qboCatalog.js";
import type * as qboConnection from "../qboConnection.js";
import type * as qboSaved from "../qboSaved.js";
import type * as qboStock from "../qboStock.js";
import type * as qboSync from "../qboSync.js";
import type * as recurring from "../recurring.js";
import type * as recurringPayments from "../recurringPayments.js";
import type * as salespeople from "../salespeople.js";
import type * as seed from "../seed.js";
import type * as shipstation from "../shipstation.js";
import type * as skuHistory from "../skuHistory.js";
import type * as skus from "../skus.js";
import type * as storefronts from "../storefronts.js";
import type * as syncs from "../syncs.js";
import type * as training from "../training.js";
import type * as users from "../users.js";
import type * as wooOrders from "../wooOrders.js";
import type * as wooSync from "../wooSync.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  carts: typeof carts;
  categories: typeof categories;
  channels: typeof channels;
  clientApi: typeof clientApi;
  clients: typeof clients;
  commerce: typeof commerce;
  crons: typeof crons;
  formSubmissions: typeof formSubmissions;
  fulfillment: typeof fulfillment;
  http: typeof http;
  importWoo: typeof importWoo;
  intake: typeof intake;
  intakePayload: typeof intakePayload;
  inventory: typeof inventory;
  invoices: typeof invoices;
  "lib/access": typeof lib_access;
  "lib/cartLine": typeof lib_cartLine;
  "lib/catalog": typeof lib_catalog;
  "lib/catalogQuery": typeof lib_catalogQuery;
  "lib/clientApi": typeof lib_clientApi;
  "lib/clientCatalog": typeof lib_clientCatalog;
  "lib/clients": typeof lib_clients;
  "lib/command": typeof lib_command;
  "lib/domain": typeof lib_domain;
  "lib/intakeWork": typeof lib_intakeWork;
  "lib/licenses": typeof lib_licenses;
  "lib/listings": typeof lib_listings;
  "lib/memberMail": typeof lib_memberMail;
  "lib/members": typeof lib_members;
  "lib/orderFlow": typeof lib_orderFlow;
  "lib/orderHistory": typeof lib_orderHistory;
  "lib/orderLines": typeof lib_orderLines;
  "lib/orderStatus": typeof lib_orderStatus;
  "lib/orders": typeof lib_orders;
  "lib/payment": typeof lib_payment;
  "lib/productGrouping": typeof lib_productGrouping;
  "lib/products": typeof lib_products;
  "lib/qbo/collect": typeof lib_qbo_collect;
  "lib/qbo/comparison": typeof lib_qbo_comparison;
  "lib/qbo/intuit": typeof lib_qbo_intuit;
  "lib/qbo/model": typeof lib_qbo_model;
  "lib/qbo/protocol": typeof lib_qbo_protocol;
  "lib/qbo/saved": typeof lib_qbo_saved;
  "lib/qbo/vault": typeof lib_qbo_vault;
  "lib/qboJobs": typeof lib_qboJobs;
  "lib/qboStock": typeof lib_qboStock;
  "lib/queues": typeof lib_queues;
  "lib/recurring": typeof lib_recurring;
  "lib/recurringSquare": typeof lib_recurringSquare;
  "lib/sameValue": typeof lib_sameValue;
  "lib/sendgrid": typeof lib_sendgrid;
  "lib/shipstation": typeof lib_shipstation;
  "lib/shipstationJobs": typeof lib_shipstationJobs;
  "lib/skuSearch": typeof lib_skuSearch;
  "lib/stock": typeof lib_stock;
  "lib/syncState": typeof lib_syncState;
  "lib/terms": typeof lib_terms;
  "lib/termsLedger": typeof lib_termsLedger;
  "lib/tigris": typeof lib_tigris;
  "lib/woo": typeof lib_woo;
  licenseDocuments: typeof licenseDocuments;
  memberMail: typeof memberMail;
  members: typeof members;
  migrations: typeof migrations;
  openingStock: typeof openingStock;
  overview: typeof overview;
  procurement: typeof procurement;
  promotions: typeof promotions;
  qbo: typeof qbo;
  qboBridge: typeof qboBridge;
  qboCatalog: typeof qboCatalog;
  qboConnection: typeof qboConnection;
  qboSaved: typeof qboSaved;
  qboStock: typeof qboStock;
  qboSync: typeof qboSync;
  recurring: typeof recurring;
  recurringPayments: typeof recurringPayments;
  salespeople: typeof salespeople;
  seed: typeof seed;
  shipstation: typeof shipstation;
  skuHistory: typeof skuHistory;
  skus: typeof skus;
  storefronts: typeof storefronts;
  syncs: typeof syncs;
  training: typeof training;
  users: typeof users;
  wooOrders: typeof wooOrders;
  wooSync: typeof wooSync;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
