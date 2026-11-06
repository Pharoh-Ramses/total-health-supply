export const ORDERING_TITLE = "How ordering works";

export const ORDERING_SUMMARY =
  "Payment clears before we purchase or ship. A listed product is available to order, and that listing is not a promise of immediate dispatch.";

export const ORDERING_STEPS = [
  {
    title: "Choose the supplies",
    text: "Search the shop or tell us what a care setting needs. A pricing request can name products and quantities. It does not create an order or reserve stock.",
  },
  {
    title: "Payment clears first",
    text: "We purchase from a vendor and ship only after payment clears. We do not ship an order before it is paid.",
  },
  {
    title: "Missing goods come to our warehouse",
    text: "When the goods are not already here, they come from the vendor to our warehouse. They are not sent unpaid from a supplier as a catalog promise.",
  },
  {
    title: "A listing is not immediate dispatch",
    text: "The catalog can keep a product listed so it can be ordered. That listing does not mean the item is on the shelf or that it will dispatch today.",
  },
] as const;
