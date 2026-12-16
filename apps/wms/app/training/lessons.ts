export type Lesson = {
  id: string;
  title: string;
  summary: string;
  seconds: number;
};

type Course = {
  id: string;
  title: string;
  lessons: readonly [Lesson, ...Lesson[]];
};

export const courses: readonly [Course, ...Course[]] = [
  {
    id: "inventory",
    title: "Inventory management",
    lessons: [
      {
        id: "01-find-stock",
        title: "Find free stock",
        summary:
          "Match the SKU and pack size, then check how many units are free after reservations.",
        seconds: 64.9,
      },
      {
        id: "02-receive-delivery",
        title: "Receive a delivery",
        summary:
          "Check the packing slip against delivery history and record only the units that arrived.",
        seconds: 82.9,
      },
      {
        id: "03-correct-receipt",
        title: "Correct a receipt",
        summary:
          "Check prior corrections and enter the difference between the receipt and the delivery.",
        seconds: 85.9,
      },
      {
        id: "04-physical-count",
        title: "Record a physical count",
        summary:
          "Include reserved units in your count and check what changed if you need to start over.",
        seconds: 85.2,
      },
    ],
  },
  {
    id: "orders",
    title: "Order management",
    lessons: [
      {
        id: "01-manual-order",
        title: "Create a manual order",
        summary: "Choose the storefront, enter the shipping address and add each SKU and quantity.",
        seconds: 81.2,
      },
      {
        id: "02-payment-stock",
        title: "Check payment and stock",
        summary:
          "Verify payment and compare the units ordered with the units reserved for each SKU.",
        seconds: 89.5,
      },
      {
        id: "03-dispatch-order",
        title: "Dispatch an order",
        summary:
          "Check the ShipStation handoff and mark the order dispatched when the goods leave.",
        seconds: 65.9,
      },
      {
        id: "04-cancel-order",
        title: "Cancel an order",
        summary: "Check whether you need to void a shipment in ShipStation before releasing stock.",
        seconds: 91.9,
      },
    ],
  },
];

export function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
