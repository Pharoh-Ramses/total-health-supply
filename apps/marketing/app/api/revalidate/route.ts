import { revalidateTag } from "next/cache";
import { parseBody } from "next-sanity/webhook";
import { type NextRequest, NextResponse } from "next/server";

import { assessRevalidateRequest } from "@/lib/cms/revalidate-request";
import { editorialTag } from "@/sanity/project";

type WebhookBody = {
  projectId?: string;
  dataset?: string;
};

export async function POST(request: NextRequest) {
  const secret = process.env.SANITY_REVALIDATE_SECRET?.trim();
  let parsed: Awaited<ReturnType<typeof parseBody<WebhookBody>>>;
  try {
    parsed = await parseBody<WebhookBody>(request, secret || undefined, false);
  } catch {
    return NextResponse.json({ error: "malformed-body" }, { status: 400 });
  }

  const decision = assessRevalidateRequest({
    secretConfigured: Boolean(secret),
    signatureValid: parsed.isValidSignature,
    projectId: parsed.body?.projectId,
    dataset: parsed.body?.dataset,
  });
  if (!decision.ok) {
    return NextResponse.json({ error: decision.reason }, { status: decision.status });
  }

  revalidateTag(editorialTag, { expire: 0 });
  return NextResponse.json({ revalidated: true });
}
