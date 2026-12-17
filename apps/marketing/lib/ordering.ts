export const ORDERING_TITLE = "How ordering works";

export const PAYMENT_TIMING =
  "Payment clears before we purchase or ship unless you place the order on approved Net 30 terms.";

export const ORDERING_SUMMARY =
  `${PAYMENT_TIMING} A listing is not a promise of immediate dispatch.`;

export const ORDERING_STEPS = [
  {
    title: "Choose the supplies",
    text: "Search the shop or tell us what a care setting needs. A pricing request can name products and quantities. It does not create an order or reserve stock.",
  },
  {
    title: "Payment clears first for card and standard invoice orders",
    text: "If you select approved Net 30 terms at checkout, we can order supplies and ship before you pay. Pay by the due date on your invoice. Applying for credit alone does not change when payment is due.",
  },
  {
    title: "Allow time for items we need to order",
    text: "If we need to order supplies from a vendor, they come to our warehouse before we ship them to you.",
  },
  {
    title: "Check delivery timing",
    text: "A listing is not a promise of immediate dispatch. Contact customer care before ordering if you need supplies by a specific date.",
  },
] as const;
