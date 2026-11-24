# Grouped products and a scoped external storefront API

The warehouse used to show every variant SKU as a separate shop listing and had no external API for client storefronts. We added a grouped `products` parent above leaf `skus`, kept client catalog selection and pricing rules on the client connection, and exposed one versioned `/api/v1/*` HTTP API scoped by hashed keys in `clientApiKeys`.

## Grouped products above leaf SKUs

Shoppers expect one catalog card per item with variant choices such as size or pack count. Warehouse stock, picking, QuickBooks links, and per-unit pricing still belong to leaf `skus`. Putting `products` above `skus` and rolling up active variants into `storefrontProducts` keeps browse pages collapsed while preserving exact leaf-SKU fulfillment.

We considered storing variant arrays inside a single SKU document or grouping only in the frontend. Storing variants inside one SKU document breaks warehouse stock, receipts, and QuickBooks item mapping. Grouping only in the frontend makes cursor pagination, sorting, and category counts inaccurate.

## Client catalog rules and pricing on the connection

Each external storefront shares the same warehouse catalog. Storing `catalogRule`, `pricingRule`, and `clientCatalogOverrides` on the client connection lets `evaluateClientOffer` and `resolveStorefrontPrice` drive `storefrontListings` and `storefrontProducts` without copying catalog rows or branching code per client. Explicit per-SKU entries in `wholesalePrices` and `storefrontListings.manualRetailPrice` still override the default rule when staff set them.

## One key-scoped external API and signed webhooks

External storefronts call one shared `/api/v1/*` HTTP API (`GET /api/v1/catalog`, `GET /api/v1/catalog/skus`, `GET /api/v1/catalog/product`, `POST /api/v1/orders`, and `GET /api/v1/orders`). Each Bearer token resolves through its SHA-256 hash in `clientApiKeys` to one storefront, one client, and explicit scopes (`catalog:read`, `orders:write`, `orders:read`). When warehouse staff dispatch an order for a storefront with webhooks enabled, the backend queues an HMAC-SHA256 signed `order.shipped` delivery in `clientWebhookDeliveries`.

We rejected per-client HTTP routes and direct Convex client credentials. Per-client routes multiply deployment changes as new clients join. Direct Convex credentials would couple external websites to internal table shapes and risk exposing `skus.cost`, `qboItemId`, or another storefront's orders.
