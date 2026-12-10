"use client";

import type { LicenseDocument } from "@ths/backend/licenses";
import { useEffect, useRef, useState, type DragEvent } from "react";

import { licenseUploadAction } from "@/app/actions/members";
import { AccountIcon } from "@/components/account/account-icon";
import { Button } from "@/components/ui/button";
import { CONTACT_EMAIL } from "@/lib/contact-config";
import {
  documentInputs,
  fileSize,
  LICENSE_FILE_ACCEPT,
  licenseFileProblem,
} from "@/lib/members/prescription";
import { cn } from "@/lib/utils";

type Upload =
  | { kind: "empty"; problem: string | null }
  | { kind: "uploading"; file: File; progress: number }
  | { kind: "uploaded"; file: File; document: LicenseDocument }
  | { kind: "failed"; file: File; message: string }
  | { kind: "unavailable" };

/** Where the document stands, for the form that holds it. */
export type UploadStatus = "none" | "uploading" | "uploaded" | "failed";

const STATUS: Record<Upload["kind"], UploadStatus> = {
  empty: "none",
  uploading: "uploading",
  uploaded: "uploaded",
  failed: "failed",
  unavailable: "none",
};

type LicenseDocumentInputProps = {
  id: string;
  /** Whether the bucket takes uploads. When it does not, the input says to email the license instead. */
  available: boolean;
  /** Ends "You can email your license to … ", such as "after you apply". */
  emailWhen: string;
  /** A refusal from the form's own submit. */
  error?: string;
  onStatusChange?: (status: UploadStatus) => void;
};

const FAILED = "The upload did not go through. Check your connection and try again.";

/**
 * Uploads a license photo or PDF as soon as it is picked, straight to the
 * private bucket, then writes its key into hidden inputs for the form.
 */
export function LicenseDocumentInput({ id, available, emailWhen, error, onStatusChange }: LicenseDocumentInputProps) {
  const [upload, setUpload] = useState<Upload>(available ? { kind: "empty", problem: null } : { kind: "unavailable" });
  const [dragging, setDragging] = useState(false);
  const run = useRef(0);
  const request = useRef<XMLHttpRequest | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const refocus = useRef(false);
  // The parent's callback changes identity on every render; reading it through a ref keeps an upload alive across them.
  const statusChange = useRef(onStatusChange);
  useEffect(() => {
    statusChange.current = onStatusChange;
  });

  useEffect(() => {
    const pending = request;
    return () => {
      run.current += 1;
      pending.current?.abort();
      statusChange.current?.("none");
    };
  }, []);
  useEffect(() => {
    if (refocus.current && upload.kind === "empty") {
      refocus.current = false;
      input.current?.focus();
    }
  }, [upload]);

  function show(next: Upload) {
    setUpload(next);
    statusChange.current?.(STATUS[next.kind]);
  }

  function stop() {
    run.current += 1;
    request.current?.abort();
    request.current = null;
  }

  async function send(file: File) {
    stop();
    const current = run.current;
    show({ kind: "uploading", file, progress: 0 });
    const signed = await licenseUploadAction({ name: file.name, contentType: file.type, size: file.size });
    if (current !== run.current) return;
    if (!signed.ok) return show({ kind: "failed", file, message: signed.refusal.message });
    if (signed.value.kind === "unavailable") return show({ kind: "unavailable" });

    const { url, key } = signed.value;
    const xhr = new XMLHttpRequest();
    request.current = xhr;
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (event) => {
      if (current === run.current && event.lengthComputable) {
        show({ kind: "uploading", file, progress: event.loaded / event.total });
      }
    };
    xhr.onload = () => {
      if (current !== run.current) return;
      request.current = null;
      show(
        xhr.status >= 200 && xhr.status < 300
          ? { kind: "uploaded", file, document: { key, name: file.name, contentType: file.type, size: file.size } }
          : { kind: "failed", file, message: FAILED },
      );
    };
    xhr.onerror = () => {
      if (current !== run.current) return;
      request.current = null;
      show({ kind: "failed", file, message: FAILED });
    };
    xhr.send(file);
  }

  function pick(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    const problem = licenseFileProblem(file);
    if (problem) {
      stop();
      show({ kind: "empty", problem });
      return;
    }
    void send(file);
  }

  function remove() {
    stop();
    refocus.current = true;
    show({ kind: "empty", problem: null });
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    pick(event.dataTransfer.files[0]);
  }

  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  if (upload.kind === "unavailable") {
    return (
      <p
        id={id}
        className="rounded-md border border-border bg-surface px-4 py-3 font-display text-sm leading-relaxed text-ink-secondary"
      >
        Document upload is unavailable. You can email your license to{" "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary hover:underline">
          {CONTACT_EMAIL}
        </a>{" "}
        {emailWhen}.
      </p>
    );
  }

  const message = upload.kind === "empty" ? (upload.problem ?? error) : upload.kind === "failed" ? null : error;
  /** Progress and completion, said once each. A failure is an alert of its own. */
  const announcement =
    upload.kind === "uploading" ? `Uploading ${upload.file.name}` : upload.kind === "uploaded" ? `${upload.file.name} uploaded.` : "";

  return (
    <div>
      {upload.kind === "empty" ? (
        <>
          <input
            ref={input}
            id={id}
            type="file"
            accept={LICENSE_FILE_ACCEPT}
            className="peer sr-only"
            aria-describedby={message ? `${hintId} ${errorId}` : hintId}
            aria-invalid={message ? true : undefined}
            onChange={(event) => pick(event.target.files?.[0])}
          />
          <label
            htmlFor={id}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex min-h-16 cursor-pointer items-center gap-3 rounded-md border border-dashed bg-bg px-4 py-3 font-display text-sm text-ink-secondary transition-colors",
              "hover:bg-primary-subtle/40 peer-focus-visible:ring-2",
              message
                ? "border-danger peer-focus-visible:ring-danger/20"
                : "border-border-input hover:border-primary peer-focus-visible:border-primary peer-focus-visible:ring-primary/25",
              dragging && "border-primary bg-primary-subtle/60",
            )}
          >
            <AccountIcon name="upload" className="size-5 shrink-0 text-primary" />
            <span>
              <span className="font-medium text-primary">Choose a file</span>
              <span className="hidden sm:inline"> or drag it here</span>
            </span>
          </label>
        </>
      ) : (
        <FileRow
          id={id}
          upload={upload}
          error={error}
          onRemove={remove}
          onRetry={() => upload.kind === "failed" && void send(upload.file)}
        />
      )}

      {upload.kind === "uploaded"
        ? documentInputs(upload.document).map((field) => (
            <input key={field.name} type="hidden" name={field.name} value={field.value} />
          ))
        : null}

      <p id={hintId} className="mt-1.5 font-display text-xs leading-relaxed text-muted">
        PDF, JPG, PNG, or WebP, up to 10 MB. Authorized THS staff can view this file to verify your license.
      </p>
      {message ? (
        <p id={errorId} role="alert" className="mt-1 font-display text-xs text-danger">
          {message}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

function FileRow({
  id,
  upload,
  error,
  onRemove,
  onRetry,
}: {
  id: string;
  upload: Extract<Upload, { file: File }>;
  /** A refusal from the form's own submit, which takes the place of the failure message. */
  error?: string;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const { file } = upload;
  const percent = upload.kind === "uploading" ? Math.round(upload.progress * 100) : null;
  const failed = upload.kind === "failed";

  return (
    <div
      className={cn(
        "rounded-md border bg-bg px-4 py-3 font-display text-sm",
        failed ? "border-danger/50" : "border-border",
      )}
    >
      <div className="flex items-start gap-3">
        <AccountIcon
          name={failed ? "alert" : upload.kind === "uploaded" ? "check" : "file"}
          className={cn(
            "mt-0.5 size-5 shrink-0",
            failed ? "text-danger" : upload.kind === "uploaded" ? "text-success-ink" : "text-muted",
          )}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink" title={file.name}>
            {file.name}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {fileSize(file.size)}
            {" · "}
            {upload.kind === "uploading"
              ? `Uploading ${percent}%`
              : upload.kind === "uploaded"
                ? "Uploaded"
                : "Upload failed"}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRemove}
          className="-my-1 -mr-2 min-h-11 shrink-0 sm:min-h-0"
        >
          Remove<span className="sr-only"> {file.name}</span>
        </Button>
      </div>
      {percent !== null ? (
        <div
          role="progressbar"
          aria-label={`Uploading ${file.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-raised"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-[var(--duration-fast)]"
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}
      {failed ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-8">
          <p role="alert" className="text-xs text-danger">
            {error ?? upload.message}
          </p>
          {/* Carries the field's id, so a refused submit focuses the way out. */}
          <button
            id={id}
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center text-xs font-semibold text-primary hover:underline sm:min-h-0"
          >
            Try again<span className="sr-only"> uploading {file.name}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
