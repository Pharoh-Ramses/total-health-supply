import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lightweight readiness probe for Vercel. Intentionally avoids Payload, Clerk,
 * and Convex imports so it still responds when those integrations misconfigure.
 */
export async function GET() {
  const required = {
    DATABASE_URL: Boolean(process.env.DATABASE_URL?.trim()),
    PAYLOAD_SECRET: Boolean(process.env.PAYLOAD_SECRET?.trim()),
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: Boolean(
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim(),
    ),
    CLERK_SECRET_KEY: Boolean(process.env.CLERK_SECRET_KEY?.trim()),
  } as const;

  const optional = {
    NEXT_PUBLIC_SITE_URL: Boolean(process.env.NEXT_PUBLIC_SITE_URL?.trim()),
    NEXT_PUBLIC_CONVEX_URL: Boolean(process.env.NEXT_PUBLIC_CONVEX_URL?.trim()),
    SENDGRID_API_KEY: Boolean(process.env.SENDGRID_API_KEY?.trim()),
  } as const;

  const missingRequired = (
    Object.entries(required) as Array<[keyof typeof required, boolean]>
  )
    .filter(([, present]) => !present)
    .map(([name]) => name);

  const ok = missingRequired.length === 0;

  return NextResponse.json(
    {
      ok,
      service: "@ths/web",
      missingRequired,
      required,
      optional,
    },
    {
      status: ok ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
