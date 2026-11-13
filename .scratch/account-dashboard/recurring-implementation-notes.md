# Backend implementation decisions

API contract is recurring-api.md. Typecheck passed before tests were added. No deployment or Square writes occurred.

The Grok review recurring-review.md is present. Its concrete duplicate-order concern is addressed by prepareRoutineOrder/completeRoutineOrder in fulfillment.ts. Preparation checks all MAIN free quantities before calling existing insertOrder. Completion settles that exact order and never calls acceptCheckout. Shared insertOrder/moveStock/applyPayment/releaseAndClose keep stock logic centralized. The review's alternate charge-first/no-discount choices conflict with the explicit implementation brief and were not adopted.

Generic WMS cancellation must preserve a recurring order while payment is sending, unknown, pending or locally paid. Generic staff confirmation cannot bypass automatic payment reconciliation. Before beginSend we also recheck membership, current quote, merchant config, and the prepared order state. After beginSend, pause/cancel only affect future dates.

Webhook validates HMAC over configured URL plus raw body with WebCrypto verify. It schedules provider GET, then validates reference, merchant location, customer, amount/currency, status and known payment ID. A verified callback is evidence to look up a payment, never an instruction to accept its amount blindly.

Mutation proof will run only after source and tests settle. Parent must keep covered backend files unchanged during that proof.
