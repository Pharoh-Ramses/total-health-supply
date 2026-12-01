"use client";
import { useQuery } from "convex/react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useRef } from "react";
import { api } from "@ths/backend/api";
import { Pager, usePagedQuery } from "@/components/paging";
import {
  Empty,
  Field,
  NoticeLine,
  PageHeader,
  Section,
  Table,
  Tabs,
  inputClass,
  linkClass,
  primaryButton,
  secondaryButton,
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
const states = [
  "blocked",
  "queued",
  "sending",
  "unknown",
  "posted",
  "rejected",
  "review",
] as const;
export default function QboPosting() {
  const params = useSearchParams();
  const state = states.find((s) => s === params.get("state"));
  const policy = useQuery(api.qboStock.policy, {});
  const jobs = usePagedQuery(
    api.qboStock.jobsPage,
    { ...(state ? { state } : {}) },
    { size: 25 },
  );
  const top = useRef<HTMLDivElement>(null);
  const command = useCommand();
  return (
    <div className="space-y-8">
      <PageHeader title="Pushing to QuickBooks">
        Choose which warehouse stock changes push to QuickBooks. Reading from
        QuickBooks works without this. Every change stays recorded here, even
        when QuickBooks is unavailable.
      </PageHeader>
      <NoticeLine notice={command.notice} />
      <Section title="Posting policy">
        <p className="max-w-[70ch] text-sm text-ink-secondary">
          Confirm this policy with your accountant before enabling posting.
          Vendor bills and sales transactions may already change QuickBooks
          quantities. Posting the same receipt or shipment twice would duplicate
          the accounting effect. Saved inventory reads never change warehouse
          stock.
        </p>
        {policy === undefined ? (
          <Empty>Loading policy…</Empty>
        ) : (
          <form
            key={policy?.configuredAt ?? "new"}
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const choice = (key: string) =>
                f.get(key) === "post" ? ("post" as const) : ("skip" as const);
              await command.run(
                "qbo.configurePolicy",
                {
                  adjustAccountId: String(f.get("account")),
                  adjustAccountName: String(f.get("accountName")),
                  receipt: choice("receipt"),
                  manual: choice("manual"),
                  dispatch: choice("dispatch"),
                },
                () =>
                  "Policy saved. Existing blocked jobs remain blocked until explicitly released.",
              );
            }}
          >
            <Field label="Inventory adjustment account ID">
              <input
                className={inputClass}
                name="account"
                inputMode="numeric"
                pattern="[0-9]+"
                defaultValue={policy?.adjustAccountId ?? ""}
                required
              />
            </Field>
            <Field label="Account name">
              <input
                name="accountName"
                className={inputClass}
                defaultValue={policy?.adjustAccountName ?? ""}
              />
            </Field>
            {(
              [
                ["receipt", "Supplier receipts"],
                ["manual", "Count and receipt corrections"],
                ["dispatch", "Dispatched orders"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={label}>
                <select
                  name={key}
                  className={inputClass}
                  defaultValue={policy?.[key] ?? "skip"}
                >
                  <option value="skip">Do not post, accounted elsewhere</option>
                  <option value="post">
                    Post inventory quantity adjustment
                  </option>
                </select>
              </Field>
            ))}
            <label className="sm:col-span-2 flex gap-2 text-sm">
              <input type="checkbox" required />I confirmed this policy and
              account, including how duplicate accounting is prevented.
            </label>
            <button className={primaryButton} disabled={command.busy}>
              Save policy
            </button>
            {policy && (
              <p className="text-sm">
                Company {policy.realmId} · {policy.environment}. Changing the
                connected company does not move a sent job to the new company.
              </p>
            )}
          </form>
        )}
      </Section>
      <Section title="Delivery jobs">
        <Tabs
          label="QuickBooks delivery status"
          items={[
            { href: "?", label: "All", active: !state },
            ...states.map((s) => ({
              href: `?state=${s}`,
              label: s,
              active: state === s,
            })),
          ]}
        />
        {jobs.rows === undefined ? (
          <Empty>Loading jobs…</Empty>
        ) : jobs.rows.length === 0 ? (
          <Empty>
            {jobs.number === 1
              ? "No delivery jobs in this view."
              : "No more delivery jobs."}
          </Empty>
        ) : (
          <div
            ref={top}
            aria-busy={jobs.status === "loading"}
            className={`space-y-5 transition-opacity duration-150 ${jobs.status === "loading" ? "opacity-60" : ""}`}
          >
            {jobs.rows.map((job) => (
              <article
                className="space-y-3 rounded-lg border border-border p-4"
                key={job._id}
              >
                <h3 className="font-semibold">{job.note}</h3>
                <p className="text-sm">
                  {when(job.createdAt)} · {job.state.kind} · {job.attempts}{" "}
                  attempts
                </p>
                {job.state.kind === "blocked" && (
                  <p role="status">
                    {job.state.reason.replaceAll("_", " ")} {job.state.detail}
                  </p>
                )}
                {job.state.kind === "rejected" && (
                  <p role="alert">{job.state.fault}</p>
                )}
                {job.state.kind === "review" && (
                  <p role="alert">{job.state.why}</p>
                )}
                {job.docNumber && (
                  <p className="text-sm">
                    Look up document {job.docNumber} in QuickBooks before
                    resolving an unclear result.
                  </p>
                )}
                <Table head={["SKU", "Quantity change", "Item link"]}>
                  {job.lines.map((l) => (
                    <tr key={l.skuId}>
                      <td className="py-1 pr-4">
                        <Link
                          href={`/products/${l.skuId}`}
                          className={linkClass}
                        >
                          {l.sku}
                        </Link>
                      </td>
                      <td className="pr-4">
                        {l.qtyDiff > 0 ? "+" : ""}
                        {l.qtyDiff}
                      </td>
                      <td>{l.qboItemId ?? "Missing"}</td>
                    </tr>
                  ))}
                </Table>
                {job.state.kind === "blocked" && (
                  <button
                    className={secondaryButton}
                    disabled={command.busy || !policy}
                    onClick={() =>
                      command.run(
                        "qbo.releaseBlocked",
                        { jobId: job._id },
                        (r) =>
                          `Released ${r.released}, excluded by policy ${r.dropped}, still blocked ${r.skipped}.`,
                      )
                    }
                  >
                    Release after fixing setup
                  </button>
                )}
                {(job.state.kind === "review" ||
                  job.state.kind === "unknown") && (
                  <form
                    className="flex flex-wrap gap-3 items-end"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      await command.run(
                        "qbo.resolveJob",
                        {
                          jobId: job._id,
                          resolution: {
                            kind: "found",
                            qboTxnId: String(f.get("transaction")),
                          },
                        },
                        () =>
                          "Existing QuickBooks transaction recorded. No new posting was sent.",
                      );
                    }}
                  >
                    <Field label="Existing QuickBooks transaction ID">
                      <input
                        name="transaction"
                        className={inputClass}
                        pattern="[0-9]+"
                        required
                      />
                    </Field>
                    <button className={secondaryButton} disabled={command.busy}>
                      Record found transaction
                    </button>
                  </form>
                )}
                {(job.state.kind === "review" ||
                  job.state.kind === "rejected") && (
                  <form
                    className="space-y-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await command.run(
                        "qbo.resolveJob",
                        { jobId: job._id, resolution: { kind: "resend" } },
                        () =>
                          "Staff-approved resend queued with a new request identity.",
                      );
                    }}
                  >
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" required />I searched QuickBooks
                      and confirmed no adjustment exists for this change.
                    </label>
                    <button className={secondaryButton} disabled={command.busy}>
                      Authorize resend
                    </button>
                  </form>
                )}
              </article>
            ))}
          </div>
        )}
        <Pager list={jobs} noun={["job", "jobs"]} top={top} />
      </Section>
      <Link href="/quickbooks/inventory" className={linkClass}>
        Saved QuickBooks inventory comparison
      </Link>
    </div>
  );
}
