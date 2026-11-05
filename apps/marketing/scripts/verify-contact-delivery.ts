import assert from "node:assert/strict";

import { POST } from "../app/api/contact/route";

const previousKey = process.env.SENDGRID_API_KEY;
delete process.env.SENDGRID_API_KEY;

try {
  const response = await POST(
    new Request("http://localhost/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Delivery check",
        email: "delivery-check@example.invalid",
        message: "This local test must not send email.",
      }),
    }),
  );
  assert.equal(response.status, 503, "An unconfigured contact form must report unavailability.");
  assert.match(await response.text(), /"error":/, "The form needs a visible error to preserve the message.");
} finally {
  if (previousKey === undefined) delete process.env.SENDGRID_API_KEY;
  else process.env.SENDGRID_API_KEY = previousKey;
}

console.log("contact delivery configuration check passed");
