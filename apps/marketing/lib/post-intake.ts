import {
  intakeFailureCopy,
  intakeStatusCopy,
  parseAttemptId,
  parseIntakeAck,
  parseIntake,
  rotateAttempt,
  type IntakeAck,
  type NoticeState,
  type NormalizedIntake,
} from "@ths/backend/intake";

export type IntakeIdentity = {
  attemptId: string | null;
  canonical: string | null;
};

export type PostedIntake =
  | {
      ok: true;
      identity: IntakeIdentity;
      receiptId: string;
      notice: NoticeState;
      message: string;
    }
  | {
      ok: false;
      identity: IntakeIdentity;
      outcome: Exclude<IntakeAck["outcome"], "recorded" | "replay">;
      message: string;
    };

export async function postIntake(
  intake: unknown,
  identity: IntakeIdentity,
  website: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PostedIntake> {
  const parsed = parseIntake(intake);
  if (!parsed.ok) {
    return {
      ok: false,
      identity,
      outcome: "invalid",
      message: intakeFailureCopy("invalid"),
    };
  }
  const attemptId = rotateAttempt(
    identity.attemptId,
    identity.canonical,
    parsed.canonical,
  );
  const nextIdentity = { attemptId, canonical: parsed.canonical };
  try {
    const response = await fetchImpl("/api/intake", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        attemptId,
        website,
        intake: parsed.intake,
      }),
    });
    const body = parseIntakeAck(await response.json().catch(() => null));
    if (
      body &&
      (body.outcome === "recorded" || body.outcome === "replay") &&
      response.ok
    ) {
      return {
        ok: true,
        identity: { attemptId: null, canonical: null },
        receiptId: body.receiptId,
        notice: body.notice,
        message: intakeStatusCopy(parsed.intake.kind, body.notice, body.receiptId),
      };
    }
    const outcome = body && !("receiptId" in body) ? body.outcome : "unconfirmed";
    return {
      ok: false,
      identity: nextIdentity,
      outcome,
      message: intakeFailureCopy(outcome),
    };
  } catch {
    return {
      ok: false,
      identity: nextIdentity,
      outcome: "unconfirmed",
      message: intakeFailureCopy("unconfirmed"),
    };
  }
}

export function sameAttempt(before: string | null, after: string | null): boolean {
  return Boolean(before && after && parseAttemptId(before) === after);
}

export type { NormalizedIntake };
