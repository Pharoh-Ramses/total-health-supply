import { NextResponse } from "next/server";

import { submitIntake } from "@/lib/intake-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const result = await submitIntake(request);
  return NextResponse.json(result.body, { status: result.status });
}
