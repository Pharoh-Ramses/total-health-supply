import { nodemailerAdapter } from "@payloadcms/email-nodemailer";
import type { EmailAdapter } from "payload";

const defaultFromAddress =
  process.env.PAYLOAD_EMAIL_FROM_ADDRESS?.trim() ||
  process.env.SENDGRID_FROM_EMAIL?.trim() ||
  "noreply@totalhealthsupply.com";

const defaultFromName =
  process.env.PAYLOAD_EMAIL_FROM_NAME?.trim() || "Total Health Supply";

export function getPayloadEmailFrom() {
  return {
    address: defaultFromAddress,
    name: defaultFromName,
  };
}

function getMissingProductionEmailAdapter(): EmailAdapter {
  return () => ({
    defaultFromAddress,
    defaultFromName,
    name: "missing-sendgrid",
    sendEmail: async () => {
      throw new Error(
        "SENDGRID_API_KEY is not set. Payload email delivery is disabled.",
      );
    },
  });
}

function getSendGridTransportOptions() {
  const apiKey = process.env.SENDGRID_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  const port = Number.parseInt(process.env.SENDGRID_SMTP_PORT ?? "587", 10);

  return {
    host: process.env.SENDGRID_SMTP_HOST?.trim() || "smtp.sendgrid.net",
    port: Number.isFinite(port) ? port : 587,
    secure: process.env.SENDGRID_SMTP_SECURE === "true",
    auth: {
      user: "apikey",
      pass: apiKey,
    },
  };
}

export function getPayloadEmailAdapter() {
  const transportOptions = getSendGridTransportOptions();

  if (transportOptions) {
    return nodemailerAdapter({
      defaultFromAddress,
      defaultFromName,
      transportOptions,
    });
  }

  if (process.env.NODE_ENV === "production") {
    console.warn(
      "[payload] SENDGRID_API_KEY is not set. Payload auth emails (password reset, etc.) will not send.",
    );
    return getMissingProductionEmailAdapter();
  }

  return nodemailerAdapter({
    defaultFromAddress,
    defaultFromName,
  });
}
