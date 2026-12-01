"use client";

import { useId, useState, type RefObject } from "react";

import { INTAKE_FORM_META, type IntakeKind } from "@ths/backend/intake";
import {
  INTAKE_DECLINE_REASON_MAX,
  LOST_REASONS,
  LOST_REASON_LABELS,
  OUTCOMES,
  OUTCOME_LABELS,
  type IntakeOutcomeInput,
  type IntakeOutcomeKind,
  type IntakeStage,
  type LostReason,
} from "@ths/backend/intake-work";

import { Affixed } from "@/components/panels";
import {
  Field,
  NoticeLine,
  inputClass,
  primaryButton,
  secondaryButton,
  textareaClass,
  type Notice,
} from "@/components/ui";
import {
  buildCloseOutcome,
  initialCloseDialogState,
  stageBadgeMeta,
  type CloseDialogState,
} from "@/lib/form-submissions";

export type EarlierSubmissionOption = {
  receiptId: string;
  kind: IntakeKind;
  recordedAt: number;
  stage: IntakeStage;
};

function shortDate(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export function CloseSubmissionDialog({
  dialogRef,
  kind,
  earlier,
  busy,
  notice,
  onClearNotice,
  onConfirm,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  kind: IntakeKind;
  earlier: readonly EarlierSubmissionOption[];
  busy: boolean;
  notice: Notice;
  onClearNotice: () => void;
  onConfirm: (outcome: IntakeOutcomeInput) => Promise<boolean>;
}) {
  const titleId = useId();
  const earlierIds = earlier.map((item) => item.receiptId);
  const [state, setState] = useState<CloseDialogState>(() =>
    initialCloseDialogState(kind, earlierIds),
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const allowedOutcomes = OUTCOMES[kind];
  const displayNotice: Notice = validationError
    ? { tone: "error", text: validationError }
    : notice;

  function reset() {
    setState(initialCloseDialogState(kind, earlierIds));
    setValidationError(null);
    onClearNotice();
  }

  function close() {
    if (busy) return;
    reset();
    dialogRef.current?.close();
  }

  function selectOutcome(outcomeKind: IntakeOutcomeKind) {
    setValidationError(null);
    onClearNotice();
    setState((prev) => ({
      ...prev,
      outcomeKind,
      duplicateOf:
        outcomeKind === "duplicate" && !prev.duplicateOf
          ? (earlier[0]?.receiptId ?? "")
          : prev.duplicateOf,
    }));
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        reset();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-bg p-5 text-ink backdrop:bg-black/40"
    >
      <h2
        id={titleId}
        className="font-display text-lg font-semibold [text-wrap:balance]"
      >
        Close submission
      </h2>
      <p className="mt-1 font-display text-sm text-ink-secondary">
        Record the outcome for this {INTAKE_FORM_META[kind].shortBadge.toLowerCase()}{" "}
        submission. You can reopen it later if needed.
      </p>

      <form
        className="mt-4 space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const built = buildCloseOutcome(kind, state, earlierIds);
          if (!built.ok) {
            setValidationError(built.error);
            return;
          }
          setValidationError(null);
          const ok = await onConfirm(built.outcome);
          if (ok) {
            reset();
            dialogRef.current?.close();
          }
        }}
      >
        <fieldset className="space-y-2" disabled={busy}>
          <legend className="font-display text-sm font-medium text-ink">
            Outcome
          </legend>
          <div className="space-y-1.5">
            {allowedOutcomes.map((outcomeKind) => {
              const unavailable =
                outcomeKind === "duplicate" && earlier.length === 0;
              return (
                <label
                  key={outcomeKind}
                  className={[
                    "flex items-center gap-2.5 rounded-md border px-3 py-2 font-display text-sm",
                    unavailable
                      ? "cursor-not-allowed border-border bg-surface text-muted"
                      : state.outcomeKind === outcomeKind
                        ? "cursor-pointer border-primary bg-primary-subtle/50 text-ink"
                        : "cursor-pointer border-border bg-bg text-ink hover:bg-surface",
                  ].join(" ")}
                >
                  <input
                    type="radio"
                    name="outcome"
                    value={outcomeKind}
                    checked={state.outcomeKind === outcomeKind}
                    disabled={busy || unavailable}
                    onChange={() => selectOutcome(outcomeKind)}
                  />
                  <span className="font-medium">
                    {OUTCOME_LABELS[outcomeKind]}
                  </span>
                  {unavailable ? (
                    <span className="ml-auto text-xs text-muted">
                      No earlier submissions
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
        </fieldset>

        {state.outcomeKind === "lost" ? (
          <Field label="Lost reason">
            <select
              className={inputClass}
              value={state.lostReason}
              disabled={busy}
              onChange={(event) => {
                setValidationError(null);
                setState((prev) => ({
                  ...prev,
                  lostReason: event.target.value as LostReason | "",
                }));
              }}
            >
              {LOST_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {LOST_REASON_LABELS[reason]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {state.outcomeKind === "approved" ? (
          <div className="space-y-3">
            <Field
              label="Approved credit limit"
              hint="Enter dollars (whole dollars or cents, up to $1,000,000)."
            >
              <Affixed prefix="$">
                <input
                  type="text"
                  inputMode="decimal"
                  className={`${inputClass} pl-7 tabular-nums`}
                  value={state.creditLimitDollars}
                  disabled={busy}
                  placeholder="25,000"
                  onChange={(event) => {
                    setValidationError(null);
                    setState((prev) => ({
                      ...prev,
                      creditLimitDollars: event.target.value,
                    }));
                  }}
                />
              </Affixed>
            </Field>
            <div className="flex items-center justify-between rounded-md border border-border bg-surface px-3 py-2 font-display text-sm">
              <span className="text-ink-secondary">Terms</span>
              <span className="font-medium text-ink">Net 30</span>
            </div>
          </div>
        ) : null}

        {state.outcomeKind === "declined" ? (
          <Field
            label="Reason for declining"
            hint={`${state.declineReason.length}/${INTAKE_DECLINE_REASON_MAX}`}
          >
            <textarea
              className={textareaClass}
              maxLength={INTAKE_DECLINE_REASON_MAX}
              value={state.declineReason}
              disabled={busy}
              placeholder="Insufficient trade history, unverifiable bank reference…"
              onChange={(event) => {
                setValidationError(null);
                setState((prev) => ({
                  ...prev,
                  declineReason: event.target.value,
                }));
              }}
            />
          </Field>
        ) : null}

        {state.outcomeKind === "duplicate" && earlier.length > 0 ? (
          <Field label="Earlier submission">
            <select
              className={inputClass}
              value={state.duplicateOf}
              disabled={busy}
              onChange={(event) => {
                setValidationError(null);
                setState((prev) => ({
                  ...prev,
                  duplicateOf: event.target.value,
                }));
              }}
            >
              {earlier.map((item) => (
                <option key={item.receiptId} value={item.receiptId}>
                  {INTAKE_FORM_META[item.kind].shortBadge} ·{" "}
                  {shortDate(item.recordedAt)} ·{" "}
                  {stageBadgeMeta(item.stage).label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        <NoticeLine notice={displayNotice} />

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            className={secondaryButton}
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={busy}>
            {busy ? "Closing…" : "Close submission"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
