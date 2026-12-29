/* eslint-disable @next/next/no-img-element -- Temporary local photo previews use object URLs. */
"use client";
import { useEffect, useRef, useState } from "react";
import {
  RiAlertLine,
  RiCheckLine,
  RiFileImageLine,
  RiLoader4Line,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { useStudioAccountId } from "@/features/session/SessionProvider";
import {
  loadUploads,
  saveUploads,
  removeUploads,
  uploadScope,
} from "./upload-store";
import { Button } from "@/components/base/buttons/button";
import { ProgressBar } from "@/components/base/progress/progress";
import { api, ApiError, API_BASE_URL, errorMessage } from "@/lib/api-client";
type Ticket = {
  id: string;
  status: string;
  uploadUrl?: string;
  headers?: Record<string, string>;
};
type Upload = {
  key: string;
  file: File;
  state: "waiting" | "sending" | "sent" | "failed";
  message: string;
};
const PHOTO_TYPES =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

function uploadMime(file: File) {
  if (
    [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
    ].includes(file.type)
  )
    return file.type;
  if (
    (!file.type || file.type === "application/octet-stream") &&
    /\.hei[cf]$/i.test(file.name)
  )
    return "image/heic";
  return null;
}

export async function guestRequest<T>(
  path: string,
  token?: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(API_BASE_URL + "/api/studio/guest" + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    signal: signal || AbortSignal.timeout(20_000),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `StudioGuest ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json();
  if (!response.ok)
    throw new ApiError(
      payload.error || "Could not upload. Please try again.",
      response.status,
      payload.code,
    );
  return payload.data;
}
export function UploadPhotos({
  projectId,
  guestToken,
  onBusy,
  onComplete,
  disabled = false,
  compact = false,
}: {
  projectId?: string;
  guestToken?: string;
  onBusy?: (busy: boolean) => void;
  onComplete?: () => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const userId = useStudioAccountId();
  const [scope, setScope] = useState("");
  const [restoring, setRestoring] = useState(true);
  const [storageNotice, setStorageNotice] = useState("");
  const [online, setOnline] = useState(true);
  const [rows, setRows] = useState<Upload[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const lock = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const latestRun = useRef<(rows: Upload[]) => Promise<void>>(async () => {});
  const latestRows = useRef(rows);
  useEffect(() => {
    latestRows.current = rows;
  });
  useEffect(() => {
    latestRun.current = run;
  });
  useEffect(() => {
    let alive = true;
    uploadScope(projectId, userId, guestToken)
      .then(async (key) => {
        if (!key) return;
        if (alive) setScope(key);
        const stored = await loadUploads(key);
        if (!alive) return;
        setScope(key);
        setRows(
          stored.map((r) => ({
            key: r.key,
            file: r.file,
            state: "waiting",
            message: "Ready to resume",
          })),
        );
      })
      .catch(() => {
        if (alive)
          setStorageNotice(
            "Recovery storage is unavailable. Keep this page open while uploading.",
          );
      })
      .finally(() => {
        if (alive) setRestoring(false);
      });
    return () => {
      alive = false;
      abort.current?.abort();
    };
  }, [projectId, userId, guestToken]);
  useEffect(() => {
    const sync = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine)
        setRows((value) =>
          value.map((r) =>
            r.state === "failed"
              ? { ...r, state: "waiting", message: "Reconnecting..." }
              : r,
          ),
        );
      if (navigator.onLine)
        void latestRun.current(
          latestRows.current.filter((r) => r.state !== "sent"),
        );
      else abort.current?.abort();
    };
    queueMicrotask(() => setOnline(navigator.onLine));
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  useEffect(() => {
    if (
      !restoring &&
      !disabled &&
      online &&
      rows.some((r) => r.state === "waiting")
    )
      void latestRun.current(rows.filter((r) => r.state === "waiting"));
  }, [restoring, disabled, online, rows]);
  useEffect(() => {
    onBusy?.(busy || restoring || rows.some((r) => r.state !== "sent"));
  }, [busy, restoring, rows, onBusy]);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  async function run(queue: Upload[]) {
    if (lock.current || disabled || !queue.length || !navigator.onLine) return;
    lock.current = true;
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    let uploaded = false;
    const update = (key: string, state: Upload["state"], message: string) => {
      if (!controller.signal.aborted)
        setRows((value) =>
          value.map((row) =>
            row.key === key ? { ...row, state, message } : row,
          ),
        );
    };
    try {
      for (const row of queue) {
        if (controller.signal.aborted) break;
        update(row.key, "sending", "Uploading…");
        try {
          const input = {
            requestId: row.key,
            filename: row.file.name,
            byteSize: row.file.size,
            mimeType: uploadMime(row.file) ?? row.file.type,
          };
          const base = `/api/studio/projects/${projectId}/photos`;
          const ticket = guestToken
            ? await guestRequest<Ticket>(
                "/uploads",
                guestToken,
                input,
                AbortSignal.any([
                  controller.signal,
                  AbortSignal.timeout(20000),
                ]),
              )
            : await api.post<Ticket>(base, input, {
                signal: AbortSignal.any([
                  controller.signal,
                  AbortSignal.timeout(20000),
                ]),
              });
          if (ticket.status === "FAILED" || ticket.status === "CANCELLED")
            throw new Error(
              "This upload expired or could not be processed. Select the photo again.",
            );
          if (ticket.uploadUrl) {
            const response = await fetch(ticket.uploadUrl, {
              method: "PUT",
              headers: ticket.headers,
              body: row.file,
              credentials: "omit",
              referrerPolicy: "no-referrer",
              signal: AbortSignal.any([
                controller.signal,
                AbortSignal.timeout(120_000),
              ]),
            });
            if (!response.ok && response.status !== 412)
              throw new Error(
                "The photo did not finish uploading. Retry when your connection is ready.",
              );
          }
          if (guestToken)
            await guestRequest(
              `/uploads/${ticket.id}/complete`,
              guestToken,
              {},
              AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
            );
          else
            await api.post(
              `${base}/${ticket.id}/complete`,
              {},
              {
                signal: AbortSignal.any([
                  controller.signal,
                  AbortSignal.timeout(20000),
                ]),
              },
            );
          await removeUploads([row.key]).catch(() => {});
          update(row.key, "sent", "Upload complete");
          uploaded = true;
        } catch (error) {
          update(row.key, "failed", errorMessage(error));
        }
      }
    } finally {
      lock.current = false;
      setBusy(false);
      // One library refresh per batch; polling keeps processing progress live between files.
      if (uploaded && !controller.signal.aborted) onComplete?.();
      if (controller.signal.aborted)
        setRows((value) =>
          value.map((r) =>
            r.state === "sending"
              ? {
                  ...r,
                  state: "waiting",
                  message: "Connection interrupted. Ready to retry.",
                }
              : r,
          ),
        );
    }
  }
  async function choose(files: FileList | readonly File[] | null) {
    if (!files || lock.current || busy || disabled || restoring) return;
    setError("");
    if (files.length > 100) {
      setError("Choose up to 100 photos at a time.");
      return;
    }
    const valid: Upload[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(files).slice(0, 100)) {
      if (!uploadMime(file) || file.size < 1 || file.size > 15 * 1024 * 1024)
        rejected.push(file.name);
      else
        valid.push({
          key: crypto.randomUUID(),
          file,
          state: "waiting",
          message: "Waiting",
        });
    }
    if (!valid.length) {
      if (rejected.length)
        setError(
          compact
            ? Array.from(files).some((file) => file.size > 15 * 1024 * 1024)
              ? "Photo too large. Choose one under 15 MB."
              : "Choose a JPG, PNG, WebP or HEIC photo."
            : "No supported photos selected. Choose JPEG, PNG, WebP or HEIC, up to 15 MB each.",
        );
      return;
    }
    const pending = rows.filter((row) => row.state !== "sent");
    if (pending.length + valid.length > 100) {
      setError(
        "Finish or discard pending uploads before choosing more than 100 photos.",
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (
        !scope ||
        !(await saveUploads(
          valid.map((row) => ({
            key: row.key,
            scope,
            file: row.file,
            expires: Date.now() + 86400000,
          })),
        ))
      )
        setStorageNotice(
          "This batch exceeds recovery storage (200 MB). Keep this page open, or choose fewer photos at a time.",
        );
    } catch {
      setStorageNotice(
        "Recovery storage is unavailable. Keep this page open while uploading.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
    const next = [...pending, ...valid];
    setRows(next);
    void run(next);
    if (rejected.length)
      setError(
        compact
          ? "Some photos couldn't be added. Use JPG, PNG, WebP or HEIC under 15 MB."
          : `${rejected.length} photo(s) skipped. Choose JPEG, PNG, WebP or HEIC, up to 15 MB each.`,
      );
  }
  const completed = rows.filter((row) => row.state === "sent").length;
  const failed = rows.filter((row) => row.state === "failed").length;
  const pending = rows.length - completed;
  const unavailable = busy || disabled || restoring;
  if (compact)
    return (
      <section
        aria-label="Upload photos"
        className="grid gap-4"
        aria-busy={busy || restoring}
      >
        <div
          className="grid justify-items-center gap-4 rounded-3xl border border-dashed border-border-button-default bg-background-secondary-default p-6 text-center transition-colors duration-150 data-[drag-over=true]:border-accent-500 data-[drag-over=true]:bg-accent-50 sm:p-8"
          data-drag-over={dragOver}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("Files")) {
              event.preventDefault();
              if (!unavailable) setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            if (!unavailable) void choose(event.dataTransfer.files);
          }}
        >
          <RiUploadCloud2Line className="size-9 text-accent-600" aria-hidden />
          <label className="relative inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-border-button-default bg-background-primary-default px-6 py-3 text-body-medium text-text-primary outline-none transition-colors hover:bg-background-secondary-hover focus-within:ring-2 focus-within:ring-border-focus-ring">
            {restoring
              ? "Checking photos"
              : busy
                ? "Uploading"
                : "Choose photos"}
            <input
              className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-wait"
              aria-label="Choose photos"
              type="file"
              accept={PHOTO_TYPES}
              multiple
              disabled={unavailable}
              onChange={(event) => {
                void choose(event.target.files);
                event.target.value = "";
              }}
            />
          </label>
          <p className="text-caption-1-regular text-text-tertiary">
            Drop photos here · JPG, PNG, WebP, HEIC
          </p>
        </div>
        {rows.length > 0 && (busy || pending > 0) && (
          <div className="grid gap-2" role="status">
            <span className="text-caption-1-medium text-text-secondary">
              {completed} / {rows.length} uploaded
            </span>
            <ProgressBar
              value={completed}
              maxValue={rows.length}
              aria-label="Photos uploaded"
              showValueLabel={false}
            />
          </div>
        )}
        {rows.some((row) => row.state !== "sent") && (
          <div
            className="grid grid-cols-4 gap-2 sm:grid-cols-6"
            aria-label="Uploading photos"
          >
            {rows
              .filter((row) => row.state !== "sent")
              .map((row, index) => (
                <UploadThumbnail
                  key={row.key}
                  file={row.file}
                  state={row.state}
                  index={index}
                />
              ))}
          </div>
        )}
        {!online && (
          <p
            role="status"
            className="text-caption-1-medium text-text-secondary"
          >
            Offline. Uploads will resume.
          </p>
        )}
        {storageNotice && (
          <p
            role="status"
            className="text-caption-1-medium text-text-secondary"
          >
            Keep this tab open to finish uploading.
          </p>
        )}
        {error && (
          <p role="alert" className="text-body-regular text-text-error-primary">
            {error}
          </p>
        )}
        {failed > 0 && (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <span className="text-body-regular text-text-error-primary">
              A photo didn&apos;t upload.
            </span>
            <Button
              color="secondary"
              isDisabled={busy || disabled || !online || restoring}
              onPress={() => run(rows.filter((row) => row.state !== "sent"))}
            >
              Retry
            </Button>
            <Button
              color="tertiary"
              isDisabled={busy}
              onPress={async () => {
                try {
                  await removeUploads(
                    rows
                      .filter((row) => row.state !== "sent")
                      .map((row) => row.key),
                  );
                  setRows((value) =>
                    value.filter((row) => row.state === "sent"),
                  );
                } catch {
                  setError("Couldn't clear this upload. Try again.");
                }
              }}
            >
              Remove unfinished
            </Button>
          </div>
        )}
      </section>
    );
  return (
    <section className="studio-upload-panel" aria-label="Upload photos">
      <div
        className="studio-dropzone"
        data-drag-over={dragOver || undefined}
        aria-busy={busy || restoring}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("Files")) {
            event.preventDefault();
            if (!unavailable) setDragOver(true);
          }
        }}
        onDragLeave={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          )
            setDragOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          if (!unavailable) void choose(event.dataTransfer.files);
        }}
      >
        <span className="studio-upload-orbit" aria-hidden="true">
          {busy || restoring ? (
            <RiLoader4Line className="animate-spin motion-reduce:animate-none" />
          ) : completed > 0 && pending === 0 ? (
            <RiCheckLine />
          ) : (
            <RiUploadCloud2Line />
          )}
        </span>
        <div className="studio-dropzone-copy">
          <h2>
            {busy
              ? "Your photos are on their way."
              : restoring
                ? "Picking up where you left off…"
                : "Bring your memories together."}
          </h2>
          <p>
            {busy
              ? "Keep this page open while your files upload."
              : "Drop your favourite photos here, or choose them from your device."}
          </p>
        </div>
        <label className="upload-picker">
          {busy ? "Uploading…" : "Choose photos"}
          <input
            aria-label="Choose photos"
            aria-describedby="studio-upload-formats"
            type="file"
            accept={PHOTO_TYPES}
            multiple
            disabled={unavailable}
            onChange={(event) => {
              void choose(event.target.files);
              event.target.value = "";
            }}
          />
        </label>
        <p id="studio-upload-formats" className="studio-upload-formats">
          JPEG, PNG, WebP or HEIC · up to 15 MB each · 100 per batch
        </p>
      </div>
      {!online && (
        <p className="studio-notice" role="status">
          Offline. Uploads resume when your connection returns.
        </p>
      )}
      {restoring && (
        <p className="studio-upload-status" role="status">
          Checking unfinished uploads…
        </p>
      )}
      {storageNotice && (
        <p className="studio-notice" role="status">
          {storageNotice}
        </p>
      )}
      {error && (
        <p className="studio-notice is-error" role="alert">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <div className="studio-batch-progress">
          <div>
            <p role="status">
              {completed} of {rows.length} uploaded
              {failed ? ` · ${failed} need a retry` : ""}
            </p>
            <span>
              {busy
                ? "Uploading files"
                : pending
                  ? "Unfinished uploads"
                  : "Files received"}
            </span>
          </div>
          <ProgressBar
            value={completed}
            maxValue={rows.length}
            aria-label="Files uploaded"
            showValueLabel={false}
          />
          <p>
            Uploaded files are checked before they count as ready for your
            design.
          </p>
        </div>
      )}
      {rows.length > 0 && (
        <details
          className="studio-upload-queue"
          open={pending > 0 || undefined}
        >
          <summary>
            Batch details{" "}
            <span>
              {rows.length} {rows.length === 1 ? "photo" : "photos"}
            </span>
          </summary>
          <ul>
            {rows.map((row) => (
              <li key={row.key} data-upload-state={row.state}>
                <span className="studio-queue-icon" aria-hidden="true">
                  {row.state === "sending" ? (
                    <RiLoader4Line className="animate-spin motion-reduce:animate-none" />
                  ) : row.state === "sent" ? (
                    <RiCheckLine />
                  ) : row.state === "failed" ? (
                    <RiAlertLine />
                  ) : (
                    <RiFileImageLine />
                  )}
                </span>
                <div>
                  <strong title={row.file.name}>{row.file.name}</strong>
                  <small>{row.message}</small>
                </div>
                <span className="studio-file-size">
                  {(row.file.size / 1024 / 1024).toFixed(1)} MB
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {rows.some((row) => row.state !== "sent") && (
        <Button
          color="secondary"
          isDisabled={busy || disabled || !online || restoring}
          onPress={() => run(rows.filter((row) => row.state !== "sent"))}
        >
          Retry failed uploads
        </Button>
      )}
      {!busy && rows.some((r) => r.state !== "sent") && (
        <Button
          color="tertiary"
          onPress={async () => {
            try {
              await removeUploads(
                rows.filter((r) => r.state !== "sent").map((r) => r.key),
              );
              setRows((value) => value.filter((r) => r.state === "sent"));
            } catch {
              setError("Could not clear recovery storage. Try again.");
            }
          }}
        >
          Discard pending uploads
        </Button>
      )}
      <p className="studio-recovery-note">
        Unfinished uploads can resume on this device for 24 hours. Keep original
        photos until uploading finishes.
        {guestToken
          ? " Guest recovery needs this browser tab and an active invitation."
          : " Your originals are uploaded privately; friends can only contribute through an invitation."}
      </p>
    </section>
  );
}

function UploadThumbnail({
  file,
  state,
  index,
}: {
  file: File;
  state: Upload["state"];
  index: number;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const value = URL.createObjectURL(file);
    queueMicrotask(() => setUrl(value));
    return () => URL.revokeObjectURL(value);
  }, [file]);
  return (
    <div
      className="relative aspect-square overflow-hidden rounded-xl bg-background-tertiary-default"
      aria-label={`Photo ${index + 1}: ${state}`}
    >
      {url && (
        <img
          src={url}
          alt="Selected photo"
          className="size-full object-cover"
        />
      )}
      <span className="absolute end-1 bottom-1 rounded-full bg-background-primary-default p-1 text-accent-600">
        {state === "failed" ? (
          <RiAlertLine aria-hidden className="size-4 text-text-error-primary" />
        ) : (
          <RiLoader4Line
            aria-hidden
            className="size-4 motion-safe:animate-spin"
          />
        )}
      </span>
    </div>
  );
}
