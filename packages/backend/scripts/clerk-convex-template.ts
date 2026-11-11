/**
 * Creates or updates the Clerk JWT template `convex` that Convex verifies.
 * Run once per Clerk instance with that instance's secret key:
 *   CLERK_SECRET_KEY=sk_... bun scripts/clerk-convex-template.ts
 * Staff access reads `org_slug`; shopper access reads the token subject.
 * Shopper linking reads `email` and `email_verified` to claim an imported Woo customer.
 */
const NAME = "convex";
const CLAIMS = {
  aud: "convex",
  name: "{{user.full_name}}",
  email: "{{user.primary_email_address}}",
  email_verified: "{{user.email_verified}}",
  org_id: "{{org.id}}",
  org_slug: "{{org.slug}}",
  org_role: "{{org.role}}",
};

const key = process.env.CLERK_SECRET_KEY?.trim();
if (!key) {
  console.error("Set CLERK_SECRET_KEY to the Clerk instance's secret key.");
  process.exit(1);
}

async function clerk(method: string, path: string, body?: unknown) {
  const response = await fetch(`https://api.clerk.com/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(`${method} ${path} ${response.status}: ${JSON.stringify(json)}`);
  return json;
}

const templates = (await clerk("GET", "/jwt_templates")) as Array<{ id: string; name: string }>;
const existing = templates.find((template) => template.name === NAME);
const body = { name: NAME, claims: CLAIMS };
const saved = existing ? await clerk("PATCH", `/jwt_templates/${existing.id}`, body) : await clerk("POST", "/jwt_templates", body);
console.log(`${existing ? "updated" : "created"} ${saved.id} ${JSON.stringify(saved.claims)}`);
