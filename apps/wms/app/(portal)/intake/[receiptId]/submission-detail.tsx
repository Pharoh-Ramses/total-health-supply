"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import type { ReactNode } from "react";

import { api } from "@ths/backend/api";
import {
  DEPARTMENT_LABELS,
  INTAKE_FORM_META,
  LEGAL_FORM_LABELS,
  PAYMENT_METHOD_LABELS,
  PREFERRED_CONTACT_LABELS,
  intakeContact,
  intakeLabel,
  type NormalizedIntake,
} from "@ths/backend/intake";

import { formatPhone } from "@/components/membership-dialogs";
import { BackLink } from "@/components/panels";
import {
  Badge,
  Empty,
  Section,
  Table,
  linkClass,
  secondaryButton,
  when,
} from "@/components/ui";
import {
  formTabHref,
  formatIntakeAddress,
  kindBadgeTone,
  noticeBadgeMeta,
  submissionSourcePath,
} from "@/lib/form-submissions";

export function SubmissionDetail({ receiptId }: { receiptId: string }) {
  const receipt = useQuery(api.formSubmissions.detail, { receiptId });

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

  const { intake } = receipt;
  const meta = INTAKE_FORM_META[intake.kind];
  const notice = noticeBadgeMeta(receipt.notice);
  const contact = intakeContact(intake);
  const sourcePath = submissionSourcePath(intake.kind, intake.sourcePath);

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

      <SubmissionBody intake={intake} />
    </div>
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
            <Section title="Notes">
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
