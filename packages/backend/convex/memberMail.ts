import { internalAction } from "./_generated/server";
import {
  buildMemberMail,
  DEFAULT_SHOP_URL,
  DEFAULT_STAFF_EMAIL,
  memberMailEventV,
} from "./lib/memberMail";

export const send = internalAction({
  args: { event: memberMailEventV },
  handler: async (_ctx, { event }) => {
    const apiKey = process.env.SENDGRID_API_KEY?.trim();
    if (!apiKey) {
      return { sent: false as const, reason: "unconfigured" as const };
    }
    const staffEmail = process.env.CONTACT_EMAIL_TO?.trim() || DEFAULT_STAFF_EMAIL;
    const from = process.env.CONTACT_EMAIL_FROM?.trim() || staffEmail;
    const shopUrl = process.env.SHOP_URL?.trim() || DEFAULT_SHOP_URL;
    const mail = buildMemberMail(event, { staffEmail, shopUrl });

    try {
      const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: mail.to }] }],
          from: { email: from, name: "Total Health Supply" },
          ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
          subject: mail.subject,
          content: [{ type: "text/plain", value: mail.text }],
        }),
        signal: AbortSignal.timeout(4_000),
      });
      if (response.status === 202) {
        return { sent: true as const, status: 202 };
      }
      return { sent: false as const, reason: "rejected" as const, status: response.status };
    } catch {
      return { sent: false as const, reason: "error" as const };
    }
  },
});
