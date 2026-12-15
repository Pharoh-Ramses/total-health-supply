export type Lesson = {
  id: string;
  title: string;
  summary: string;
  seconds: number;
};

export const lessons: readonly Lesson[] = [
  {
    id: "01-find-stock",
    title: "Find free stock",
    summary: "Match the SKU and pack size, then check how many units are free after reservations.",
    seconds: 64.9,
  },
  {
    id: "02-receive-delivery",
    title: "Receive a delivery",
    summary:
      "Check the packing slip against delivery history and record only the units that arrived.",
    seconds: 82.5,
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
];

export function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
