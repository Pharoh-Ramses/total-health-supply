import { draftMode } from "next/headers";
import { redirect } from "next/navigation";

import { previewRedirectPath } from "@/lib/cms/preview-path";

export async function GET(request: Request) {
  const draft = await draftMode();
  draft.disable();
  const path = previewRedirectPath(new URL(request.url).searchParams.get("path")) ?? "/";
  redirect(path);
}
