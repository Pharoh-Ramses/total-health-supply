import { dataset, projectId } from "@/sanity/project";

export type RevalidateDecision =
  | { ok: true }
  | { ok: false; status: 400 | 401 | 503; reason: string };

export function assessRevalidateRequest(input: {
  secretConfigured: boolean;
  signatureValid: boolean | null;
  projectId: unknown;
  dataset: unknown;
}): RevalidateDecision {
  if (!input.secretConfigured) {
    return { ok: false, status: 503, reason: "missing-secret" };
  }
  if (input.signatureValid !== true) {
    return { ok: false, status: 401, reason: "bad-signature" };
  }
  if (input.projectId !== projectId || input.dataset !== dataset) {
    return { ok: false, status: 400, reason: "wrong-project" };
  }
  return { ok: true };
}
