import { ImageResponse } from "next/og";

export const shareImageAlt =
  "Total Health Supply — medical supplies for clinics and care facilities";
export const shareImageSize = { width: 1200, height: 630 };
export const shareImageContentType = "image/png";

export function ShareImage(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(160deg, #f4f9fc 0%, #ffffff 42%, #e8f4fb 100%)",
          color: "#16303c",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: "-0.02em",
            color: "#00ace0",
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: "#00ace0",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 20,
              fontWeight: 700,
            }}
          >
            TH
          </div>
          Total Health Supply
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.04em",
              maxWidth: 920,
            }}
          >
            Medical supplies for clinics and care facilities
          </div>
          <div
            style={{
              fontSize: 28,
              lineHeight: 1.4,
              color: "#4a6570",
              maxWidth: 820,
            }}
          >
            Search 68,000+ SKUs with clear pricing and stock status.
          </div>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 20,
            color: "#4a6570",
          }}
        >
          <span>Wholesale catalog · Clinics · ASCs · Care facilities</span>
          <span style={{ color: "#00ace0", fontWeight: 600 }}>totalhealth.supply</span>
        </div>
      </div>
    ),
    { ...shareImageSize },
  );
}
