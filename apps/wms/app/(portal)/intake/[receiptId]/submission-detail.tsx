"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { api } from "@ths/backend/api";
import {
  DEPARTMENT_LABELS,
  INTAKE_FORM_META,
  LEGAL_FORM_LABELS,
  PAYMENT_METHOD_LABELS,
  PREFERRED_CONTACT_LABELS,
  intakeContact,
  intakeLabel,
  type IntakeKind,
  type NormalizedIntake,
} from "@ths/backend/intake";
import {
  INTAKE_NOTE_MAX,
  LOST_REASON_LABELS,
  OUTCOME_LABELS,
  type ConfirmationState,
  type IntakeOutcome,
  type IntakeOutcomeInput,
} from "@ths/backend/intake-work";

import { formatPhone, waitingAge } from "@/components/membership-dialogs";
import { BackLink, Card } from "@/components/panels";
import {
  Badge,
  Empty,
  Field,
  NoticeLine,
  Section,
  Table,
  linkClass,
  primaryButton,
  secondaryButton,
  textareaClass,
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  describeConfirmationState,
  describeTimelineEntry,
  formTabHref,
  formatCents,
  formatIntakeAddress,
  kindBadgeTone,
  noticeBadgeMeta,
  outcomeBadgeTone,
  stageBadgeMeta,
  submissionSourcePath,
} from "@/lib/form-submissions";
import { resolveStaffName, type StaffDirectory } from "@/lib/staff-names";

import { CloseSubmissionDialog } from "./close-submission-dialog";

type Detail = NonNullable<FunctionReturnType<typeof api.formSubmissions.detail>>;

function shortDate(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export function SubmissionDetail({
  receiptId,
  staff,
}: {
  receiptId: string;
  staff: StaffDirectory;
}) {
  const receipt = useQuery(api.formSubmissions.detail, { receiptId });
  const actionCommand = useCommand();
  const closeCommand = useCommand();
  const closeDialogRef = useRef<HTMLDialogElement>(null);

  if (receipt === undefined) {
    return <Empty>Loading submission…</Empty>;
  }

  if (receipt === null) {
    return (
      <div className="space-y-4">
        <BackLink href="/intake">All submissions</BackLink>
        <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
          <p className="font-display text-sm font-medium text-ink">
            Submission not found.
          </p>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            No recorded submission matches reference{" "}
            <code className="font-mono text-xs text-ink">{receiptId}</code>.
          </p>
          <div className="mt-4">
            <Link href="/intake" className={secondaryButton}>
              Back to Form Submissions
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { intake, work, knownAs, receiptId: id } = receipt;
  const meta = INTAKE_FORM_META[intake.kind];
  const notice = noticeBadgeMeta(receipt.notice);
  const contact = intakeContact(intake);
  const sourcePath = submissionSourcePath(intake.kind, intake.sourcePath);
  const ownedByViewer = work.stage === "open" && work.owner === staff.you;
  const busy = actionCommand.busy || closeCommand.busy;

  async function onTake() {
    await actionCommand.run("intake.take", { receiptId: id });
  }

  async function onSpam() {
    await actionCommand.run("intake.close", {
      receiptId: id,
      outcome: { kind: "spam" },
    });
  }

  async function onReopen() {
    await actionCommand.run("intake.reopen", { receiptId: id });
  }

  async function onClose(outcome: IntakeOutcomeInput): Promise<boolean> {
    actionCommand.setNotice(null);
    const result = await closeCommand.run("intake.close", {
      receiptId: id,
      outcome,
    });
    return result.ok;
  }

  function openCloseDialog() {
    actionCommand.setNotice(null);
    closeCommand.setNotice(null);
    closeDialogRef.current?.showModal();
  }

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 font-display text-sm"
        >
          <BackLink href={formTabHref(intake.kind)}>{meta.label}</BackLink>
          <Dot />
          <Link href="/intake" className="text-muted hover:text-primary">
            All submissions
          </Link>
        </nav>

        <h1 className="font-display text-3xl font-semibold tracking-tight [text-wrap:balance]">
          {intakeLabel(intake)}
        </h1>

        <div className="flex flex-wrap items-center gap-2 font-display text-sm text-ink-secondary">
          <Badge tone={kindBadgeTone(intake.kind)}>{meta.shortBadge}</Badge>
          <Badge tone={notice.tone}>
            {notice.label}
            {receipt.providerStatus != null
              ? ` (${receipt.providerStatus})`
              : ""}
          </Badge>
          {intake.campaign ? (
            <Badge tone="neutral">Campaign: {intake.campaign}</Badge>
          ) : null}
          <Dot />
          <time
            dateTime={new Date(receipt.recordedAt).toISOString()}
            className="tabular-nums"
          >
            {when(receipt.recordedAt)}
          </time>
          <Dot />
          <span className="font-mono text-xs tabular-nums text-muted">
            Ref {receipt.receiptId}
          </span>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-border bg-bg px-4 py-3 font-display text-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <HeaderStatusLine receipt={receipt} staff={staff} />
            {work.stage === "closed" ? (
              <ClosedOutcomeDetails outcome={work.outcome} />
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            {work.stage === "new" ? (
              <>
                <button
                  type="button"
                  className={primaryButton}
                  disabled={busy}
                  onClick={() => void onTake()}
                >
                  Take it
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={busy}
                  onClick={openCloseDialog}
                >
                  Close…
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={busy}
                  onClick={() => void onSpam()}
                >
                  Spam
                </button>
              </>
            ) : work.stage === "open" ? (
              <>
                {ownedByViewer ? null : (
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={busy}
                    onClick={() => void onTake()}
                  >
                    Take it
                  </button>
                )}
                <button
                  type="button"
                  className={ownedByViewer ? primaryButton : secondaryButton}
                  disabled={busy}
                  onClick={openCloseDialog}
                >
                  Close…
                </button>
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={busy}
                  onClick={() => void onSpam()}
                >
                  Spam
                </button>
              </>
            ) : (
              <button
                type="button"
                className={secondaryButton}
                disabled={busy}
                onClick={() => void onReopen()}
              >
                Reopen
              </button>
            )}
          </div>
        </div>

        <NoticeLine notice={actionCommand.notice} />

        <p className="max-w-[65ch] font-display text-sm text-ink-secondary">
          Recorded from{" "}
          <code className="font-mono text-xs text-ink">{sourcePath}</code> on
          totalhealth.supply. {meta.receiptDisclaimer.trim()} Email provider
          acceptance is not delivery.
        </p>
      </header>

      <section
        aria-label="Contact summary"
        className="rounded-lg border border-border bg-surface px-5 py-4 font-display text-sm"
      >
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DetailField label="Contact" value={contact.name} />
          {contact.organization ? (
            <DetailField label="Organization" value={contact.organization} />
          ) : null}
          <DetailField
            label="Email"
            value={
              <a
                className={`${linkClass} [overflow-wrap:anywhere]`}
                href={`mailto:${contact.email}`}
              >
                {contact.email}
              </a>
            }
          />
          <DetailField
            label="Phone"
            value={
              contact.phone ? (
                <a
                  className={`${linkClass} tabular-nums`}
                  href={`tel:${contact.phone}`}
                >
                  {formatPhone(contact.phone)}
                </a>
              ) : (
                <span className="text-muted">Not provided</span>
              )
            }
          />
        </dl>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-8">
          <SubmissionBody intake={intake} />
          <NotesSection
            key={receipt.receiptId}
            receiptId={receipt.receiptId}
            kind={intake.kind}
          />
          <TimelineSection
            recordedAt={receipt.recordedAt}
            confirmation={receipt.confirmation}
            events={receipt.events}
            staff={staff}
          />
        </div>
        <aside className="space-y-6">
          <KnownAsCard knownAs={knownAs} />
        </aside>
      </div>

      <CloseSubmissionDialog
        key={receipt.receiptId}
        dialogRef={closeDialogRef}
        kind={intake.kind}
        earlier={knownAs.earlier}
        busy={closeCommand.busy}
        notice={closeCommand.notice}
        onClearNotice={() => closeCommand.setNotice(null)}
        onConfirm={onClose}
      />
    </div>
  );
}

function HeaderStatusLine({
  receipt,
  staff,
}: {
  receipt: Detail;
  staff: StaffDirectory;
}) {
  const { work } = receipt;
  switch (work.stage) {
    case "new": {
      const badge = stageBadgeMeta("new");
      return (
        <div className="flex flex-wrap items-center gap-2 text-ink-secondary">
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <span className="tabular-nums">{waitingAge(receipt.recordedAt)}</span>
        </div>
      );
    }
    case "open": {
      const badge = stageBadgeMeta("open");
      const owner = resolveStaffName(staff, work.owner, { selfLabel: "you" });
      return (
        <div className="flex flex-wrap items-center gap-2 text-ink-secondary">
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <span className="font-medium text-ink">Owned by {owner}</span>
          <Dot />
          <span className="tabular-nums">Since {when(work.since)}</span>
        </div>
      );
    }
    case "closed": {
      const closedBy = resolveStaffName(staff, work.by, { selfLabel: "you" });
      return (
        <div className="flex flex-wrap items-center gap-2 text-ink-secondary">
          <Badge tone={outcomeBadgeTone(work.outcome.kind)}>
            Closed · {OUTCOME_LABELS[work.outcome.kind]}
          </Badge>
          <span>Closed by {closedBy}</span>
          <Dot />
          <time
            dateTime={new Date(work.at).toISOString()}
            className="tabular-nums"
          >
            {when(work.at)}
          </time>
        </div>
      );
    }
    default: {
      const unreachable: never = work;
      return unreachable;
    }
  }
}

function ClosedOutcomeDetails({ outcome }: { outcome: IntakeOutcome }) {
  switch (outcome.kind) {
    case "answered":
    case "quoted":
    case "no_response":
    case "spam":
      return null;
    case "lost":
      return (
        <p className="text-ink-secondary">
          Reason: <span className="text-ink">{LOST_REASON_LABELS[outcome.reason]}</span>
        </p>
      );
    case "approved":
      return (
        <p className="tabular-nums text-ink-secondary">
          Credit limit:{" "}
          <span className="font-medium text-ink">
            {formatCents(outcome.limitCents)}
          </span>{" "}
          · Terms: <span className="font-medium text-ink">Net 30</span>
        </p>
      );
    case "declined":
      return (
        <p className="text-ink-secondary">
          Reason: <span className="text-ink">{outcome.reason}</span>
        </p>
      );
    case "duplicate":
      return (
        <p className="text-ink-secondary">
          Duplicate of{" "}
          <Link href={`/intake/${outcome.of}`} className={`${linkClass} font-mono text-xs`}>
            {outcome.of}
          </Link>
        </p>
      );
    default: {
      const unreachable: never = outcome;
      return unreachable;
    }
  }
}

function NotesSection({
  receiptId,
  kind,
}: {
  receiptId: string;
  kind: IntakeKind;
}) {
  const command = useCommand();
  const [text, setText] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const outcome = await command.run("intake.note", { receiptId, text });
    if (outcome.ok) {
      setText("");
    }
  }

  return (
    <Section title="Staff notes">
      <form
        onSubmit={onSubmit}
        className="space-y-3 rounded-lg border border-border bg-bg p-5"
      >
        <Field
          label="Add a note"
          hint={`${text.length.toLocaleString()}/${INTAKE_NOTE_MAX.toLocaleString()}`}
        >
          <textarea
            className={textareaClass}
            maxLength={INTAKE_NOTE_MAX}
            value={text}
            disabled={command.busy}
            placeholder="Record a call, follow-up, or internal context…"
            onChange={(event) => {
              if (command.notice) command.setNotice(null);
              setText(event.target.value);
            }}
          />
        </Field>
        {kind === "individual" ? (
          <p className="font-display text-xs text-ink-secondary">
            Do not record insurance member IDs, dates of birth, or diagnoses.
          </p>
        ) : null}
        <NoticeLine notice={command.notice} />
        <div className="flex justify-end">
          <button
            type="submit"
            className={secondaryButton}
            disabled={command.busy || text.trim().length === 0}
          >
            {command.busy ? "Saving…" : "Add note"}
          </button>
        </div>
      </form>
    </Section>
  );
}

function TimelineSection({
  recordedAt,
  confirmation,
  events,
  staff,
}: {
  recordedAt: number;
  confirmation: ConfirmationState | null;
  events: Detail["events"];
  staff: StaffDirectory;
}) {
  const confirmationInfo = confirmation
    ? describeConfirmationState(confirmation)
    : null;

  return (
    <Section title="Timeline">
      <ol className="divide-y divide-border rounded-lg border border-border bg-bg font-display text-sm">
        <li className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3.5">
          <span className="font-medium text-ink">Submission received</span>
          <time
            dateTime={new Date(recordedAt).toISOString()}
            className="text-xs tabular-nums text-muted"
          >
            {when(recordedAt)}
          </time>
        </li>

        {confirmationInfo ? (
          <li className="space-y-1 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={confirmationInfo.tone}>
                {confirmationInfo.label}
              </Badge>
            </div>
            {confirmationInfo.detail ? (
              <p className="text-xs text-ink-secondary">
                {confirmationInfo.detail}
              </p>
            ) : null}
          </li>
        ) : null}

        {events.map((event) => {
          const actorName = resolveStaffName(staff, event.by, {
            selfLabel: "You",
          });
          const description = describeTimelineEntry(event.entry, staff);
          return (
            <li key={event.id} className="space-y-1.5 px-5 py-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-ink">{actorName}</span>
                <time
                  dateTime={new Date(event.at).toISOString()}
                  className="text-xs tabular-nums text-muted"
                >
                  {when(event.at)}
                </time>
              </div>
              {event.entry.kind === "note" ? (
                <p className="max-w-[65ch] whitespace-pre-wrap font-body text-sm text-ink">
                  {description}
                </p>
              ) : (
                <p className="text-ink-secondary">
                  {description}
                  {event.entry.kind === "closed" &&
                  event.entry.outcome.kind === "duplicate" ? (
                    <>
                      {" "}
                      of{" "}
                      <Link
                        href={`/intake/${event.entry.outcome.of}`}
                        className={`${linkClass} font-mono text-xs`}
                      >
                        {event.entry.outcome.of}
                      </Link>
                    </>
                  ) : null}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

function KnownAsCard({ knownAs }: { knownAs: Detail["knownAs"] }) {
  const empty =
    knownAs.user === null &&
    knownAs.clients.length === 0 &&
    knownAs.earlier.length === 0;

  return (
    <Card title="Known as">
      {empty ? (
        <p className="font-display text-sm text-ink-secondary">No match</p>
      ) : (
        <div className="space-y-5 font-display text-sm">
          {knownAs.user ? (
            <div className="space-y-1">
              <h3 className="text-xs font-medium text-muted">Shop user</h3>
              <div>
                <Link
                  href={`/users/${knownAs.user.id}`}
                  className={`${linkClass} font-medium`}
                >
                  {knownAs.user.name}
                </Link>
                {knownAs.user.name !== knownAs.user.email ? (
                  <p className="break-all text-xs text-ink-secondary">
                    {knownAs.user.email}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {knownAs.clients.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-xs font-medium text-muted">Clients</h3>
              <ul className="space-y-2">
                {knownAs.clients.map((client) => (
                  <li key={client.id} className="space-y-0.5">
                    <Link
                      href={`/clients/${client.id}`}
                      className={`${linkClass} block font-medium`}
                    >
                      {client.name}
                    </Link>
                    <p className="text-xs text-ink-secondary">
                      {client.via === "user"
                        ? "Client user"
                        : "Company name match"}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {knownAs.earlier.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-xs font-medium text-muted">
                Earlier submissions
              </h3>
              <ul className="space-y-2.5">
                {knownAs.earlier.map((item) => {
                  const stage = stageBadgeMeta(item.stage);
                  return (
                    <li
                      key={item.receiptId}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/intake/${item.receiptId}`}
                          className={`${linkClass} font-medium`}
                        >
                          {INTAKE_FORM_META[item.kind].shortBadge}
                        </Link>
                        <span className="ml-1.5 text-xs tabular-nums text-muted">
                          {shortDate(item.recordedAt)}
                        </span>
                      </div>
                      <Badge tone={stage.tone}>{stage.label}</Badge>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}

function SubmissionBody({ intake }: { intake: NormalizedIntake }) {
  switch (intake.kind) {
    case "contact":
      return (
        <Section title="Message details">
          <div className="divide-y divide-border rounded-lg border border-border bg-bg">
            {intake.company || intake.departments?.length || intake.subject ? (
              <dl className="grid gap-4 p-5 font-display text-sm sm:grid-cols-2 lg:grid-cols-3">
                {intake.company ? (
                  <DetailField label="Company" value={intake.company} />
                ) : null}
                {intake.departments && intake.departments.length > 0 ? (
                  <DetailField
                    label="Departments"
                    value={
                      <div className="flex flex-wrap gap-1.5">
                        {intake.departments.map((department) => (
                          <Badge key={department} tone="neutral">
                            {DEPARTMENT_LABELS[department]}
                          </Badge>
                        ))}
                      </div>
                    }
                  />
                ) : null}
                {intake.subject ? (
                  <DetailField label="Subject" value={intake.subject} />
                ) : null}
              </dl>
            ) : null}
            <div className="p-5">
              <p className="font-display text-xs text-muted">Message</p>
              <p className="mt-2 max-w-[65ch] whitespace-pre-wrap font-body text-sm text-ink">
                {intake.message}
              </p>
            </div>
          </div>
        </Section>
      );

    case "quote":
      return (
        <div className="space-y-8">
          <Section title="Request details">
            <dl className="grid gap-4 rounded-lg border border-border bg-bg p-5 font-display text-sm sm:grid-cols-2 lg:grid-cols-3">
              <DetailField label="Organization" value={intake.organization} />
              {intake.departments && intake.departments.length > 0 ? (
                <DetailField
                  label="Departments"
                  value={
                    <div className="flex flex-wrap gap-1.5">
                      {intake.departments.map((department) => (
                        <Badge key={department} tone="neutral">
                          {DEPARTMENT_LABELS[department]}
                        </Badge>
                      ))}
                    </div>
                  }
                />
              ) : null}
              {intake.preferredContact ? (
                <DetailField
                  label="Preferred contact"
                  value={PREFERRED_CONTACT_LABELS[intake.preferredContact]}
                />
              ) : null}
              {intake.representative ? (
                <DetailField
                  label="Representative"
                  value={intake.representative}
                />
              ) : null}
              {intake.referralSource ? (
                <DetailField
                  label="Referral source"
                  value={intake.referralSource}
                />
              ) : null}
              {intake.practiceContext ? (
                <DetailField
                  label="Practice context"
                  value={intake.practiceContext}
                />
              ) : null}
              {intake.productContext ? (
                <DetailField
                  label="Product context"
                  value={intake.productContext}
                />
              ) : null}
            </dl>
          </Section>

          <Section title="Requested items">
            <div className="rounded-lg border border-border bg-bg px-5 py-2">
              <Table head={["Product", "Quantity", "Unit"]}>
                {intake.lines.map((line, index) => (
                  <tr
                    key={`${index}-${line.label}-${line.quantity}-${line.unit}`}
                    className="border-b border-border last:border-b-0"
                  >
                    <td className="py-3 pr-4 font-medium text-ink">
                      {line.label}
                    </td>
                    <td className="py-3 pr-4 tabular-nums text-ink">
                      {line.quantity}
                    </td>
                    <td className="py-3 text-ink-secondary">{line.unit}</td>
                  </tr>
                ))}
              </Table>
            </div>
          </Section>

          {intake.message ? (
            <Section title="Submitter notes">
              <div className="rounded-lg border border-border bg-bg p-5">
                <p className="max-w-[65ch] whitespace-pre-wrap font-body text-sm text-ink">
                  {intake.message}
                </p>
              </div>
            </Section>
          ) : null}
        </div>
      );

    case "individual":
      return (
        <div className="space-y-8">
          <Section title="Inquiry details">
            <dl className="grid gap-4 rounded-lg border border-border bg-bg p-5 font-display text-sm sm:grid-cols-2">
              <DetailField
                label="Full name"
                value={`${intake.firstName} ${intake.lastName}`}
              />
              <DetailField
                label="Payment method"
                value={
                  <Badge
                    tone={
                      intake.paymentMethod === "insurance" ? "info" : "positive"
                    }
                  >
                    {PAYMENT_METHOD_LABELS[intake.paymentMethod]}
                  </Badge>
                }
              />
            </dl>
          </Section>

          {intake.message ? (
            <Section title="Comments">
              <div className="rounded-lg border border-border bg-bg p-5">
                <p className="max-w-[65ch] whitespace-pre-wrap font-body text-sm text-ink">
                  {intake.message}
                </p>
              </div>
            </Section>
          ) : null}
        </div>
      );

    case "credit_application":
      return (
        <div className="space-y-8">
          <Section title="Business profile">
            <dl className="grid gap-4 rounded-lg border border-border bg-bg p-5 font-display text-sm sm:grid-cols-2 lg:grid-cols-3">
              <DetailField label="Business name" value={intake.businessName} />
              <DetailField
                label="Legal form"
                value={LEGAL_FORM_LABELS[intake.legalForm]}
              />
              <DetailField label="Business type" value={intake.businessType} />
              <DetailField
                label="In business since"
                value={
                  <span className="tabular-nums">{intake.inBusinessSince}</span>
                }
              />
              {intake.parentCompany ? (
                <DetailField
                  label="Parent company"
                  value={intake.parentCompany}
                />
              ) : null}
              {intake.requestedCreditLimit ? (
                <DetailField
                  label="Requested credit limit"
                  value={
                    <span className="tabular-nums">
                      {intake.requestedCreditLimit}
                    </span>
                  }
                />
              ) : null}
              <div className="min-w-0 sm:col-span-2 lg:col-span-3">
                <dt className="text-xs text-muted">Business address</dt>
                <dd className="mt-1 text-ink">
                  <address className="not-italic">
                    {formatIntakeAddress(intake.address).map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </address>
                </dd>
              </div>
            </dl>
          </Section>

          <Section title="Applicant & responsible principal">
            <dl className="grid gap-4 rounded-lg border border-border bg-bg p-5 font-display text-sm sm:grid-cols-2 lg:grid-cols-3">
              <DetailField
                label="Applicant"
                value={`${intake.applicantName} · ${intake.applicantTitle}`}
              />
              <DetailField
                label="Email"
                value={
                  <a
                    className={`${linkClass} [overflow-wrap:anywhere]`}
                    href={`mailto:${intake.email}`}
                  >
                    {intake.email}
                  </a>
                }
              />
              <DetailField
                label="Phone"
                value={
                  <a
                    className={`${linkClass} tabular-nums`}
                    href={`tel:${intake.phone}`}
                  >
                    {formatPhone(intake.phone)}
                  </a>
                }
              />
              {intake.principalName ? (
                <DetailField
                  label="Responsible principal"
                  value={intake.principalName}
                />
              ) : null}
              {intake.principalTitle ? (
                <DetailField
                  label="Principal title"
                  value={intake.principalTitle}
                />
              ) : null}
              {intake.principalPhone ? (
                <DetailField
                  label="Principal phone"
                  value={
                    <a
                      className={`${linkClass} tabular-nums`}
                      href={`tel:${intake.principalPhone}`}
                    >
                      {formatPhone(intake.principalPhone)}
                    </a>
                  }
                />
              ) : null}
            </dl>
          </Section>

          <Section title="Bank reference">
            <dl className="grid gap-4 rounded-lg border border-border bg-bg p-5 font-display text-sm sm:grid-cols-2 lg:grid-cols-3">
              <DetailField
                label="Institution name"
                value={intake.bankReference.institutionName}
              />
              <DetailField
                label="City / State"
                value={
                  intake.bankReference.cityState ?? (
                    <span className="text-muted">Not provided</span>
                  )
                }
              />
              <DetailField
                label="Phone"
                value={
                  intake.bankReference.phone ? (
                    <a
                      className={`${linkClass} tabular-nums`}
                      href={`tel:${intake.bankReference.phone}`}
                    >
                      {formatPhone(intake.bankReference.phone)}
                    </a>
                  ) : (
                    <span className="text-muted">Not provided</span>
                  )
                }
              />
            </dl>
          </Section>

          <Section title="Trade references">
            <div className="rounded-lg border border-border bg-bg px-5 py-2">
              <Table
                head={[
                  "Company",
                  "Contact",
                  "Phone",
                  "Account since",
                  "Credit limit",
                ]}
              >
                {intake.tradeReferences.map((reference, index) => (
                  <tr
                    key={`${index}-${reference.companyName}-${reference.phone}`}
                    className="border-b border-border last:border-b-0"
                  >
                    <td className="py-3 pr-4 font-medium text-ink">
                      {reference.companyName}
                    </td>
                    <td className="py-3 pr-4 text-ink-secondary">
                      {reference.contactName ?? "—"}
                    </td>
                    <td className="py-3 pr-4 tabular-nums">
                      <a
                        className={linkClass}
                        href={`tel:${reference.phone}`}
                      >
                        {formatPhone(reference.phone)}
                      </a>
                    </td>
                    <td className="py-3 pr-4 tabular-nums text-ink-secondary">
                      {reference.accountSince ?? "—"}
                    </td>
                    <td className="py-3 tabular-nums text-ink-secondary">
                      {reference.creditLimit ?? "—"}
                    </td>
                  </tr>
                ))}
              </Table>
            </div>
          </Section>

          <Section title="Notes & terms">
            <div className="divide-y divide-border rounded-lg border border-border bg-bg">
              {intake.notes ? (
                <div className="p-5">
                  <p className="font-display text-xs text-muted">Notes</p>
                  <p className="mt-2 max-w-[65ch] whitespace-pre-wrap font-body text-sm text-ink">
                    {intake.notes}
                  </p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 p-5 font-display text-sm">
                <Badge tone="positive">Terms accepted</Badge>
                <span className="text-ink-secondary">
                  Credit Program Terms and Conditions accepted at submission.
                </span>
              </div>
            </div>
          </Section>
        </div>
      );

    default: {
      const unreachable: never = intake;
      return unreachable;
    }
  }
}

function DetailField({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 break-words text-ink">{value}</dd>
    </div>
  );
}

function Dot() {
  return (
    <span className="text-border-strong" aria-hidden="true">
      ·
    </span>
  );
}
