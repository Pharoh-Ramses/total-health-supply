"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent } from "react";

import { api } from "@ths/backend/api";
import { INTAKE_FORM_META } from "@ths/backend/intake";
import { INTAKE_SETTINGS_MAX_RECIPIENTS } from "@ths/backend/intake-work";

import { Panel } from "@/components/panels";
import {
  Badge,
  Empty,
  NoticeLine,
  inputClass,
  primaryButton,
  secondaryButton,
  when,
  type Notice,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  addRecipient,
  hasUnsavedFormSettings,
  removeRecipient,
  validateRecipientsForSave,
} from "@/lib/form-submissions";
import { resolveStaffName, type StaffDirectory } from "@/lib/staff-names";

type SettingView = FunctionReturnType<
  typeof api.formSubmissions.settings
>[number];

type FormDraft = {
  recipients: string[];
  confirm: boolean;
};

export function FormSettingsDesk({ staff }: { staff: StaffDirectory }) {
  const settings = useQuery(api.formSubmissions.settings, {});

  if (settings === undefined) {
    return <Empty>Loading form settings…</Empty>;
  }

  return (
    <div className="space-y-6">
      {settings.map((setting) => (
        <FormSettingCard
          key={setting.kind}
          setting={setting}
          staff={staff}
        />
      ))}
    </div>
  );
}

function FormSettingCard({
  setting,
  staff,
}: {
  setting: SettingView;
  staff: StaffDirectory;
}) {
  const meta = INTAKE_FORM_META[setting.kind];
  const command = useCommand();
  const [draft, setDraft] = useState<FormDraft | null>(null);
  const [newAddress, setNewAddress] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const recipients = draft ? draft.recipients : setting.recipients;
  const confirm = draft ? draft.confirm : setting.confirm;
  const dirty = hasUnsavedFormSettings(setting, draft);
  const atLimit = recipients.length >= INTAKE_SETTINGS_MAX_RECIPIENTS;
  const displayNotice: Notice = localError
    ? { tone: "error", text: localError }
    : command.notice;

  function updateDraft(next: FormDraft) {
    setLocalError(null);
    command.setNotice(null);
    setDraft(next);
  }

  function onAddRecipient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    command.setNotice(null);
    const result = addRecipient(recipients, newAddress);
    if (!result.ok) {
      setLocalError(result.error);
      return;
    }
    setLocalError(null);
    setNewAddress("");
    setDraft({ recipients: result.recipients, confirm });
  }

  function onRemoveRecipient(address: string) {
    updateDraft({
      recipients: removeRecipient(recipients, address),
      confirm,
    });
  }

  function onDiscard() {
    setDraft(null);
    setNewAddress("");
    setLocalError(null);
    command.setNotice(null);
  }

  async function onSave() {
    const validated = validateRecipientsForSave(recipients);
    if (!validated.ok) {
      setLocalError(validated.error);
      return;
    }
    setLocalError(null);
    const outcome = await command.run(
      "intake.saveSettings",
      {
        kind: setting.kind,
        recipients: validated.recipients,
        confirm,
      },
      () => "Saved.",
    );
    if (outcome.ok) {
      setDraft(null);
      setNewAddress("");
    }
  }

  const savedBy =
    setting.updatedBy !== null
      ? resolveStaffName(staff, setting.updatedBy, { selfLabel: "you" })
      : null;

  return (
    <Panel title={meta.label} description={meta.description}>
      <div className="space-y-5 border-t border-border px-5 py-5 font-display text-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <code className="font-mono text-ink">{meta.route}</code>
          <span className="text-border-strong" aria-hidden="true">
            ·
          </span>
          {setting.isDefault ? (
            <>
              <Badge tone="neutral">Default</Badge>
              <span>Uses the default address until saved.</span>
            </>
          ) : setting.updatedAt !== null && savedBy !== null ? (
            <span className="tabular-nums">
              Last saved by {savedBy} · {when(setting.updatedAt)}
            </span>
          ) : null}
          {dirty ? <Badge tone="caution">Unsaved changes</Badge> : null}
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-medium text-ink">Notification recipients</h3>
            <span className="text-xs tabular-nums text-muted">
              {recipients.length}/{INTAKE_SETTINGS_MAX_RECIPIENTS}
            </span>
          </div>

          {recipients.length === 0 ? (
            <p className="rounded-md border border-dashed border-border px-3 py-3 text-ink-secondary">
              No recipients listed. Add at least one email address before
              saving.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {recipients.map((address) => (
                <li
                  key={address}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <span className="break-all text-ink">{address}</span>
                  <button
                    type="button"
                    disabled={command.busy}
                    aria-label={`Remove ${address} from ${meta.label}`}
                    onClick={() => onRemoveRecipient(address)}
                    className="h-8 whitespace-nowrap rounded-md px-2 text-xs font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-60"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form
            noValidate
            onSubmit={onAddRecipient}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="email"
              inputMode="email"
              autoComplete="off"
              spellCheck={false}
              aria-label={`Add recipient email for ${meta.label}`}
              value={newAddress}
              disabled={command.busy || atLimit}
              placeholder={
                atLimit
                  ? `Limit of ${INTAKE_SETTINGS_MAX_RECIPIENTS} addresses reached`
                  : "team@totalhealth.supply"
              }
              onChange={(event) => {
                if (localError) setLocalError(null);
                setNewAddress(event.target.value);
              }}
              className={`${inputClass} min-w-56 flex-1`}
            />
            <button
              type="submit"
              className={secondaryButton}
              disabled={command.busy || atLimit}
            >
              Add
            </button>
          </form>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5">
          <input
            type="checkbox"
            className="mt-1 size-4"
            checked={confirm}
            disabled={command.busy}
            onChange={(event) =>
              updateDraft({
                recipients,
                confirm: event.target.checked,
              })
            }
          />
          <span className="text-ink">
            Send a confirmation email to the person who submits this form
          </span>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
        <div className="mr-auto min-w-0" aria-live="polite">
          <NoticeLine notice={displayNotice} />
        </div>
        {dirty ? (
          <button
            type="button"
            disabled={command.busy}
            onClick={onDiscard}
            className="h-10 rounded-md px-3 font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-60"
          >
            Discard
          </button>
        ) : null}
        <button
          type="button"
          className={primaryButton}
          disabled={command.busy}
          onClick={() => void onSave()}
        >
          {command.busy ? "Saving…" : "Save"}
        </button>
      </div>
    </Panel>
  );
}
