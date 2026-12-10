import { internalAction } from "./_generated/server";
import {
  buildMemberMail,
  DEFAULT_SHOP_URL,
  DEFAULT_STAFF_EMAIL,
  memberMailEventV,
} from "./lib/memberMail";
import { bankTransferInstructions } from "./lib/payment";
import { sendSendGridMail } from "./lib/sendgrid";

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
    const mail = buildMemberMail(event, { staffEmail, shopUrl, bankTransfer: bankTransferInstructions() });

    const result = await sendSendGridMail({
      apiKey,
      to: [mail.to],
      from,
      ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
      subject: mail.subject,
      text: mail.text,
    });
    if (result.kind === "accepted") {
      return { sent: true as const, status: result.status };
    }
    if (result.kind === "rejected") {
      return { sent: false as const, reason: "rejected" as const, status: result.status };
    }
    return { sent: false as const, reason: "error" as const };
  },
});
