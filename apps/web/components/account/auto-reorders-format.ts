export function autoReorderMoney(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export function autoReorderDate(at: number) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(at);
}

export const autoReorderCadences = {
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  monthly: "Every calendar month",
};
