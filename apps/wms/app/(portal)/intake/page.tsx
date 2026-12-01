"use client";

import { useQuery } from "convex/react";
import type { PaginatedQueryItem } from "convex/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef } from "react";

import { api } from "@ths/backend/api";
import { INTAKE_FORM_META } from "@ths/backend/intake";

import { formatPhone, waitingAge } from "@/components/membership-dialogs";
import { Pager, usePagedQuery } from "@/components/paging";
import {
  Badge,
  Empty,
  PageHeader,
  Tabs,
  linkClass,
  secondaryButton,
  when,
} from "@/components/ui";
import {
  buildFormTabs,
  isEmbeddedSourcePath,
  kindBadgeTone,
  noticeBadgeMeta,
  parseFormTab,
  submissionSourcePath,
} from "@/lib/form-submissions";

type SubmissionRow = PaginatedQueryItem<typeof api.formSubmissions.list>;

export default function FormSubmissionsPage() {
  return (
    <Suspense fallback={<Empty>Loading submissions…</Empty>}>
      <FormSubmissionsContent />
    </Suspense>
  );
}

function FormSubmissionsContent() {
  const params = useSearchParams();
  const tab = parseFormTab(params.get("form"));
  const counts = useQuery(api.formSubmissions.counts, {});
  const submissions = usePagedQuery(
    api.formSubmissions.list,
    tab === "all" ? {} : { kind: tab },
    { size: 25, key: "after", scope: tab },
  );
  const topRef = useRef<HTMLDivElement>(null);

  return (
    <div className="space-y-6">
      <PageHeader title="Form Submissions">
        {tab === "all" ? (
          "Website form submissions recorded from totalhealth.supply, newest first. Select a form tab to review one intake type at a time."
        ) : (
          <>
            {INTAKE_FORM_META[tab].description} Dedicated page{" "}
            <code className="font-mono text-xs text-ink">
              {INTAKE_FORM_META[tab].route}
            </code>{" "}
            and embedded pages on totalhealth.supply.
          </>
        )}
      </PageHeader>

      <Tabs label="Form type" items={buildFormTabs(tab, counts)} />

      {submissions.rows === undefined ? (
        <Empty>Loading submissions…</Empty>
      ) : submissions.rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
          {submissions.number > 1 ? (
            <>
              <p className="font-display text-sm font-medium text-ink">
                No more submissions on this page.
              </p>
              <p className="mt-1 font-display text-sm text-ink-secondary">
                <Link href={submissions.first} className={linkClass}>
                  Return to the first page
                </Link>
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-sm font-medium text-ink">
                {tab === "all"
                  ? "No form submissions yet."
                  : `No ${INTAKE_FORM_META[tab].label.toLowerCase()} yet.`}
              </p>
              <p className="mt-1 font-display text-sm text-ink-secondary">
                {tab === "all"
                  ? "Submissions sent through forms on totalhealth.supply show up here."
                  : `Submissions sent from ${INTAKE_FORM_META[tab].route} or embedded pages on totalhealth.supply show up here.`}
              </p>
            </>
          )}
        </div>
      ) : (
        <div
          ref={topRef}
          aria-busy={submissions.status === "loading"}
          className={`transition-opacity duration-150 ${submissions.status === "loading" ? "opacity-60" : ""}`}
        >
          <ul className="space-y-3">
            {submissions.rows.map((row) => (
              <li key={row.receiptId}>
                <SubmissionCard row={row} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <Pager
        list={submissions}
        noun={["submission", "submissions"]}
        top={topRef}
      />
    </div>
  );
}

function SubmissionCard({ row }: { row: SubmissionRow }) {
  const formMeta = INTAKE_FORM_META[row.kind];
  const notice = noticeBadgeMeta(row.notice);
  const embeddedSource = isEmbeddedSourcePath(row.kind, row.sourcePath);
  const sourcePath = submissionSourcePath(row.kind, row.sourcePath);

  return (
    <article className="grid gap-4 rounded-lg border border-border bg-bg p-4 font-display text-sm sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)_auto] lg:items-start">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={kindBadgeTone(row.kind)}>{formMeta.shortBadge}</Badge>
          <Badge tone={notice.tone}>{notice.label}</Badge>
          {row.campaign ? (
            <Badge tone="neutral">Campaign: {row.campaign}</Badge>
          ) : null}
          <span className="text-xs tabular-nums text-muted">
            {waitingAge(row.recordedAt)}
          </span>
          <span className="text-xs text-border-strong" aria-hidden="true">
            ·
          </span>
          <time
            dateTime={new Date(row.recordedAt).toISOString()}
            className="text-xs tabular-nums text-muted"
          >
            {when(row.recordedAt)}
          </time>
          {embeddedSource ? (
            <>
              <span className="text-xs text-border-strong" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-muted">
                from{" "}
                <code className="font-mono text-xs text-ink-secondary">
                  {sourcePath}
                </code>
              </span>
            </>
          ) : null}
        </div>

        <div>
          <h2 className="text-base font-semibold">
            <Link
              href={`/intake/${row.receiptId}`}
              className="hover:text-primary hover:underline"
            >
              {row.label}
            </Link>
          </h2>
          {row.organization && row.organization !== row.label ? (
            <p className="mt-0.5 text-ink-secondary">{row.organization}</p>
          ) : null}
        </div>

        {row.highlights.length > 0 ? (
          <ul
            className="flex flex-wrap gap-1.5"
            aria-label="Submission highlights"
          >
            {row.highlights.map((highlight, index) => (
              <li
                key={`${index}-${highlight}`}
                className="rounded-sm border border-border bg-surface px-2 py-0.5 text-xs text-ink-secondary"
              >
                {highlight}
              </li>
            ))}
          </ul>
        ) : null}

        {row.excerpt ? (
          <p className="line-clamp-2 max-w-[65ch] font-body text-sm text-ink-secondary">
            {row.excerpt}
          </p>
        ) : null}
      </div>

      <SubmissionContactBlock row={row} />

      <div className="flex flex-wrap gap-2 lg:justify-end">
        <Link href={`/intake/${row.receiptId}`} className={secondaryButton}>
          Open details
        </Link>
      </div>
    </article>
  );
}

function SubmissionContactBlock({ row }: { row: SubmissionRow }) {
  if (!row.contactName && !row.contactEmail && !row.contactPhone) {
    return <p className="text-ink-secondary">No contact details recorded.</p>;
  }
  return (
    <dl className="min-w-0 space-y-1 rounded-md bg-surface px-3 py-2">
      <dt className="text-xs text-muted">Contact</dt>
      {row.contactName ? (
        <dd className="font-medium text-ink">{row.contactName}</dd>
      ) : null}
      {row.contactEmail ? (
        <dd>
          <a
            className={`${linkClass} [overflow-wrap:anywhere]`}
            href={`mailto:${row.contactEmail}`}
          >
            {row.contactEmail}
          </a>
        </dd>
      ) : null}
      {row.contactPhone ? (
        <dd>
          <a
            className={`${linkClass} tabular-nums`}
            href={`tel:${row.contactPhone}`}
          >
            {formatPhone(row.contactPhone)}
          </a>
        </dd>
      ) : null}
    </dl>
  );
}
