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
          "Twelve packs of gauze sit on the shelf, and a clinic wants eight. Check what is truly free before you say yes.",
        seconds: 61.542,
      },
      {
        id: "02-receive-delivery",
        title: "Receive a delivery",
        summary:
          "Six boxes arrive while Northside waits for one. Check the packing slip and see who gets the first box.",
        seconds: 74.0,
      },
      {
        id: "03-correct-receipt",
        title: "Correct a receipt",
        summary:
          "Lena counted eight packs. The receipt says ten. Work out which number to enter and leave a note for tomorrow.",
        seconds: 77.333,
      },
      {
        id: "04-physical-count",
        title: "Record a physical count",
        summary:
          "A delivery lands mid-count in aisle two. Start over, include the pickup bin, and leave a clear note behind.",
        seconds: 72.458,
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
        summary:
          "Maya needs three boxes of gloves. Only two are free. Enter her full order and see what you can set aside.",
        seconds: 98.583,
      },
      {
        id: "02-payment-stock",
        title: "Check payment and stock",
        summary:
          "Maya sends a transfer screenshot and asks if it ships today. Verify cleared funds, then trace the missing box.",
        seconds: 81.417,
      },
      {
        id: "03-dispatch-order",
        title: "Dispatch an order",
        summary:
          "The parcel is labeled, and the driver is late. See why stock stays reserved until the box actually leaves.",
        seconds: 68.958,
      },
      {
        id: "04-cancel-order",
        title: "Cancel an order",
        summary:
          "Maya catches a duplicate order just before pickup. Stop the right parcel and release the two boxes.",
        seconds: 73.333,
      },
    ],
  },
];

export function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
