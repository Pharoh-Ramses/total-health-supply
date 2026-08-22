import { NextResponse } from "next/server";

import { CONTACT_EMAIL } from "@/lib/contact-config";

export const runtime = "nodejs";

type ContactBody = {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  subject?: unknown;
  message?: unknown;
};

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: Request) {
  let body: ContactBody;
  try {
    body = (await request.json()) as ContactBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = readString(body.name);
  const email = readString(body.email);
  const phone = readString(body.phone);
  const subject = readString(body.subject);
  const message = readString(body.message);

  if (!name || !email || !message) {
    return NextResponse.json(
      { error: "Name, email, and message are required." },
      { status: 400 },
    );
  }

  const apiKey = process.env.SENDGRID_API_KEY?.trim();
  if (!apiKey) {
    console.info("[contact] submission (email not configured)", {
      name,
      email,
      subject,
    });
    return NextResponse.json({ ok: true });
  }

  const from =
    process.env.CONTACT_EMAIL_FROM?.trim() ||
    CONTACT_EMAIL;

  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: CONTACT_EMAIL }] }],
      from: { email: from, name: "Total Health Supply" },
      reply_to: { email, name },
      subject: subject
        ? `Contact form: ${subject}`
        : `Contact form submission from ${name}`,
      content: [
        {
          type: "text/plain",
          value: [
            `Name: ${name}`,
            `Email: ${email}`,
            phone ? `Phone: ${phone}` : null,
            subject ? `Subject: ${subject}` : null,
            "",
            message,
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
    }),
  });

  if (!response.ok) {
    console.error("[contact] SendGrid error", await response.text());
    return NextResponse.json(
      { error: "Unable to send message." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
