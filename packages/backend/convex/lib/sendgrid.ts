const SENDGRID_URL = "https://api.sendgrid.com/v3/mail/send";
const SENDGRID_TIMEOUT_MS = 4_000;
const DEFAULT_FROM_NAME = "Total Health Supply";

export type SendGridReplyTo = {
  email: string;
  name?: string;
};

export type SendGridMessage = {
  apiKey: string;
  to: readonly string[];
  from: string;
  fromName?: string;
  replyTo?: SendGridReplyTo;
  subject: string;
  text: string;
};

export type SendGridResult =
  | { kind: "accepted"; status: 202 }
  | { kind: "rejected"; status: number }
  | { kind: "unknown" };

export async function sendSendGridMail(
  message: SendGridMessage,
): Promise<SendGridResult> {
  if (message.to.length === 0) return { kind: "unknown" };
  try {
    const response = await fetch(SENDGRID_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${message.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: message.to.map((email) => ({ email })) }],
        from: { email: message.from, name: message.fromName ?? DEFAULT_FROM_NAME },
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        subject: message.subject,
        content: [{ type: "text/plain", value: message.text }],
      }),
      signal: AbortSignal.timeout(SENDGRID_TIMEOUT_MS),
    });
    if (response.status === 202) {
      return { kind: "accepted", status: 202 };
    }
    return { kind: "rejected", status: response.status };
  } catch {
    return { kind: "unknown" };
  }
}
