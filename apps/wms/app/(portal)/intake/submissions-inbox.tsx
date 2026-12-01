"use client";

import { useQuery } from "convex/react";
import type { PaginatedQueryItem } from "convex/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";

import { api } from "@ths/backend/api";
import { INTAKE_FORM_META } from "@ths/backend/intake";
import { OUTCOME_LABELS, type IntakeView } from "@ths/backend/intake-work";

import { Segmented } from "@/components/list-controls";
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
  FORM_VIEWS,
  buildFormTabs,
  intakeHref,
  isEmbeddedSourcePath,
  kindBadgeTone,
  noticeBadgeMeta,
  outcomeBadgeTone,
  parseFormTab,
  parseFormView,
  stageBadgeMeta,
  submissionSourcePath,
  type FormTab,
} from "@/lib/form-submissions";
import { resolveStaffName, type StaffDirectory } from "@/lib/staff-names";

type SubmissionRow = PaginatedQueryItem<typeof api.formSubmissions.list>;

export function SubmissionsInbox({ staff }: { staff: StaffDirectory }) {
  const params = useSearchParams();
  const tab = parseFormTab(params.get("form"));
  const view = parseFormView(params.get("view"));
  const counts = useQuery(api.formSubmissions.counts, {});
  const submissions = usePagedQuery(
    api.formSubmissions.list,
    tab === "all" ? { view } : { kind: tab, view },
    { size: 25, key: "after", scope: `${tab}:${view}` },
  );
  const topRef = useRef<HTMLDivElement>(null);

  const activeNewCount = counts
    ? tab === "all"
      ? counts.newTotal
      : counts.new[tab]
    : null;

  function selectView(nextView: IntakeView) {
    window.history.pushState(null, "", intakeHref({ form: tab, view: nextView }));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Form Submissions"
        actions={
          <Link href="/settings/forms" className={secondaryButton}>
            Form settings
          </Link>
        }
      >
        {tab === "all" ? (
          view === "new" ? (
            "New website form submissions from totalhealth.supply, oldest first."
          ) : (
            "Website form submissions recorded from totalhealth.supply, newest first."
          )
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

      <div className="space-y-3">
        <Tabs label="Form type" items={buildFormTabs(tab, counts, view)} />
        <Segmented
          label="Submission view"
          value={view}
          options={FORM_VIEWS.map((entry) => ({
            ...entry,
            count: entry.id === "new" ? activeNewCount : null,
          }))}
          onChange={selectView}
        />
      </div>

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
            <EmptyViewMessage tab={tab} view={view} />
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
                <SubmissionCard row={row} view={view} staff={staff} />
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

function EmptyViewMessage({ tab, view }: { tab: FormTab; view: IntakeView }) {
  const formNoun =
    tab === "all"
      ? "form submissions"
      : INTAKE_FORM_META[tab].label.toLowerCase();

  switch (view) {
    case "new":
      return (
        <>
          <p className="font-display text-sm font-medium text-ink">
            No new {formNoun}.
          </p>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            New submissions from totalhealth.supply show up here until staff
            take or close them.
          </p>
        </>
      );
    case "mine":
      return (
        <>
          <p className="font-display text-sm font-medium text-ink">
            You have no open {formNoun}.
          </p>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            Open submissions you take appear here.
          </p>
        </>
      );
    case "open":
      return (
        <>
          <p className="font-display text-sm font-medium text-ink">
            No open {formNoun}.
          </p>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            Submissions currently being worked by staff appear here.
          </p>
        </>
      );
    case "closed":
      return (
        <>
          <p className="font-display text-sm font-medium text-ink">
            No closed {formNoun}.
          </p>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            Submissions closed with an outcome appear here.
          </p>
        </>
      );
    case "all":
      return (
        <>
          <p className="font-display text-sm font-medium text-ink">
            No {formNoun} yet.
          </p>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            {tab === "all"
              ? "Submissions sent through forms on totalhealth.supply show up here."
              : `Submissions sent from ${INTAKE_FORM_META[tab].route} or embedded pages on totalhealth.supply show up here.`}
          </p>
        </>
      );
    default: {
      const unreachable: never = view;
      return unreachable;
    }
  }
}

function SubmissionCard({
  row,
  view,
  staff,
}: {
  row: SubmissionRow;
  view: IntakeView;
  staff: StaffDirectory;
}) {
  const formMeta = INTAKE_FORM_META[row.kind];
  const notice = noticeBadgeMeta(row.notice);
  const embeddedSource = isEmbeddedSourcePath(row.kind, row.sourcePath);
  const sourcePath = submissionSourcePath(row.kind, row.sourcePath);
  const showWaitingAge = view === "new" || row.work.stage === "new";

  return (
    <article className="grid gap-4 rounded-lg border border-border bg-bg p-4 font-display text-sm sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)_auto] lg:items-start">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={kindBadgeTone(row.kind)}>{formMeta.shortBadge}</Badge>
          <WorkStatusBadge row={row} staff={staff} />
          <Badge tone={notice.tone}>{notice.label}</Badge>
          {row.campaign ? (
            <Badge tone="neutral">Campaign: {row.campaign}</Badge>
          ) : null}
          {showWaitingAge ? (
            <>
              <span className="text-xs tabular-nums text-muted">
                {waitingAge(row.recordedAt)}
              </span>
              <span className="text-xs text-border-strong" aria-hidden="true">
                ·
              </span>
            </>
          ) : null}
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

function WorkStatusBadge({
  row,
  staff,
}: {
  row: SubmissionRow;
  staff: StaffDirectory;
}) {
  switch (row.work.stage) {
    case "new": {
      const stage = stageBadgeMeta("new");
      return <Badge tone={stage.tone}>{stage.label}</Badge>;
    }
    case "open": {
      const stage = stageBadgeMeta("open");
      const owner = resolveStaffName(staff, row.work.owner, {
        selfLabel: "You",
      });
      return (
        <>
          <Badge tone={stage.tone}>{stage.label}</Badge>
          <span className="text-xs font-medium text-ink">Owner: {owner}</span>
        </>
      );
    }
    case "closed":
      return (
        <Badge tone={outcomeBadgeTone(row.work.outcome.kind)}>
          {OUTCOME_LABELS[row.work.outcome.kind]}
        </Badge>
      );
    default: {
      const unreachable: never = row.work;
      return unreachable;
    }
  }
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
