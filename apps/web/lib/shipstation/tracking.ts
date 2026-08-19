const CARRIER_LABELS: Record<string, string> = {
  stamps_com: "USPS",
  usps: "USPS",
  endicia: "USPS",
  ups: "UPS",
  ups_walleted: "UPS",
  fedex: "FedEx",
  dhl_express: "DHL",
  dhl_ecommerce: "DHL eCommerce",
  ontrac: "OnTrac",
  lasership: "LaserShip",
};

export function formatCarrierLabel(carrierCode: string | null | undefined): string {
  const code = carrierCode?.trim();
  if (!code) {
    return "Carrier";
  }

  return CARRIER_LABELS[code.toLowerCase()] ?? code.replace(/_/g, " ");
}

export function trackingUrlFor(
  carrierCode: string | null | undefined,
  trackingNumber: string | null | undefined,
): string | null {
  const tracking = trackingNumber?.trim();
  if (!tracking) {
    return null;
  }

  const encoded = encodeURIComponent(tracking);
  const carrier = (carrierCode ?? "").trim().toLowerCase();

  if (
    carrier === "stamps_com" ||
    carrier === "usps" ||
    carrier === "endicia" ||
    carrier.startsWith("usps")
  ) {
    return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encoded}`;
  }

  if (carrier === "ups" || carrier === "ups_walleted" || carrier.startsWith("ups")) {
    return `https://www.ups.com/track?tracknum=${encoded}`;
  }

  if (carrier === "fedex" || carrier.startsWith("fedex")) {
    return `https://www.fedex.com/fedextrack/?trknbr=${encoded}`;
  }

  if (carrier.includes("dhl")) {
    return `https://www.dhl.com/en/express/tracking.html?AWB=${encoded}`;
  }

  return `https://www.google.com/search?q=${encoded}+tracking`;
}
