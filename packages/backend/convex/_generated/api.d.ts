/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as categories from "../categories.js";
import type * as channels from "../channels.js";
import type * as clients from "../clients.js";
import type * as commerce from "../commerce.js";
import type * as fulfillment from "../fulfillment.js";
import type * as http from "../http.js";
import type * as importWoo from "../importWoo.js";
import type * as intake from "../intake.js";
import type * as intakePayload from "../intakePayload.js";
import type * as inventory from "../inventory.js";
import type * as invoices from "../invoices.js";
import type * as lib_catalog from "../lib/catalog.js";
import type * as lib_domain from "../lib/domain.js";
import type * as lib_listings from "../lib/listings.js";
import type * as lib_qbo_collect from "../lib/qbo/collect.js";
import type * as lib_qbo_comparison from "../lib/qbo/comparison.js";
import type * as lib_qbo_intuit from "../lib/qbo/intuit.js";
import type * as lib_qbo_model from "../lib/qbo/model.js";
import type * as lib_qbo_protocol from "../lib/qbo/protocol.js";
import type * as lib_qbo_saved from "../lib/qbo/saved.js";
import type * as lib_qbo_vault from "../lib/qbo/vault.js";
import type * as payments from "../payments.js";
import type * as procurement from "../procurement.js";
import type * as promotions from "../promotions.js";
import type * as qbo from "../qbo.js";
import type * as qboBridge from "../qboBridge.js";
import type * as qboCatalog from "../qboCatalog.js";
import type * as qboConnection from "../qboConnection.js";
import type * as qboSaved from "../qboSaved.js";
import type * as seed from "../seed.js";
import type * as shipments from "../shipments.js";
import type * as shipstationSync from "../shipstationSync.js";
import type * as shipstationSyncMutations from "../shipstationSyncMutations.js";
import type * as skus from "../skus.js";
import type * as storefronts from "../storefronts.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  categories: typeof categories;
  channels: typeof channels;
  clients: typeof clients;
  commerce: typeof commerce;
  fulfillment: typeof fulfillment;
  http: typeof http;
  importWoo: typeof importWoo;
  intake: typeof intake;
  intakePayload: typeof intakePayload;
  inventory: typeof inventory;
  invoices: typeof invoices;
  "lib/catalog": typeof lib_catalog;
  "lib/domain": typeof lib_domain;
  "lib/listings": typeof lib_listings;
  "lib/qbo/collect": typeof lib_qbo_collect;
  "lib/qbo/comparison": typeof lib_qbo_comparison;
  "lib/qbo/intuit": typeof lib_qbo_intuit;
  "lib/qbo/model": typeof lib_qbo_model;
  "lib/qbo/protocol": typeof lib_qbo_protocol;
  "lib/qbo/saved": typeof lib_qbo_saved;
  "lib/qbo/vault": typeof lib_qbo_vault;
  payments: typeof payments;
  procurement: typeof procurement;
  promotions: typeof promotions;
  qbo: typeof qbo;
  qboBridge: typeof qboBridge;
  qboCatalog: typeof qboCatalog;
  qboConnection: typeof qboConnection;
  qboSaved: typeof qboSaved;
  seed: typeof seed;
  shipments: typeof shipments;
  shipstationSync: typeof shipstationSync;
  shipstationSyncMutations: typeof shipstationSyncMutations;
  skus: typeof skus;
  storefronts: typeof storefronts;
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
