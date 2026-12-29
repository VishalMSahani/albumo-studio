"use client";

import { useEffect, useRef, useState } from "react";
import type {
  CompleteGalleryUpload,
  CreateGalleryUpload,
  GalleryPhoto,
} from "../../../../packages/gallery-contracts/index";
import { Button } from "@/components/base/buttons/button";
import { useBusiness } from "@/features/business/BusinessProvider";
import { accessError, uncertainError } from "@/features/business/api";
import { ApiError, errorMessage } from "@/lib/api-client";
import type { createGalleryApi } from "./api";
import {
  privateUploadUrl,
  MAX_GALLERY_PHOTOS,
  validateGalleryFile,
} from "./helpers";

type Row = {
  id: string;
  file: File | null;
  body: CreateGalleryUpload;
  complete: CompleteGalleryUpload;
  photoId?: string;
  stage: "ticket" | "put" | "complete";
  state: "waiting" | "sending" | "processing" | "ready" | "error";
  error: string;
  uncertain: boolean;
  progress: number;
};
function putPhoto(url: string, headers: Record<string, string> | undefined, file: File, signal: AbortSignal, onProgress: (value: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const finish = (error?: Error) => {
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };
    xhr.open("PUT", url);
    xhr.withCredentials = false;
    xhr.timeout = 120_000;
    Object.entries(headers || {}).forEach(([key, value]) => xhr.setRequestHeader(key, value));
    xhr.upload.onprogress = (event) => { if (event.lengthComputable && !signal.aborted) onProgress(Math.min(99, Math.round(event.loaded / event.total * 100))); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300) || xhr.status === 412 ? finish() : finish(new Error("The private photo upload could not be confirmed. Retry the same upload."));
    xhr.onerror = () => finish(new Error("The photo upload was interrupted. Retry the same upload."));
    xhr.ontimeout = () => finish(new Error("The photo upload timed out. Retry the same upload."));
    xhr.onabort = () => finish(new Error("The photo upload was cancelled."));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    else xhr.send(file);
  });
}
export function GalleryUploads({
  api,
  galleryId,
  photos,
  photoCount,
  disabled,
  isBlocked,
  onChange,
  onPending,
  onRunning,
  onConflict,
}: {
  api: ReturnType<typeof createGalleryApi>;
  galleryId: string;
  photos: GalleryPhoto[];
  photoCount: number;
  disabled: boolean;
  isBlocked: () => boolean;
  onChange: () => void;
  onPending: (pending: boolean) => void;
  onRunning: (running: boolean) => void;
  onConflict: () => void;
}) {
  const { invalidate } = useBusiness();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const queue = useRef<Row[]>([]);
  const locked = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    return () => {
      abort.abort();
      queue.current = [];
    };
  }, []);
  const photoMap = new Map(photos.map((photo) => [photo.id, photo]));
  const pending = rows.some(
    (row) =>
      row.state !== "ready" &&
      photoMap.get(row.photoId || "")?.status !== "READY",
  );
  const unconfirmed = rows.some(
    (row) => row.state === "error" && row.uncertain,
  );
  useEffect(() => {
    onPending(pending || running);
    onRunning(running || unconfirmed);
  }, [pending, running, unconfirmed, onPending, onRunning]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (
        locked.current ||
        queue.current.some((row) => row.file && row.state !== "ready")
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  function patch(id: string, value: Partial<Row>) {
    queue.current = queue.current.map((row) =>
      row.id === id ? { ...row, ...value } : row,
    );
    setRows([...queue.current]);
  }
  function add(files: FileList | null) {
    if (!files || disabled || isBlocked() || locked.current || unconfirmed)
      return;
    const available =
      MAX_GALLERY_PHOTOS -
      photoCount -
      queue.current.filter((row) => !row.photoId && row.state !== "ready")
        .length;
    const failures: string[] = [];
    const added: Row[] = [];
    for (const file of Array.from(files)) {
      const failure = validateGalleryFile(file);
      if (failure) {
        failures.push(failure);
        continue;
      }
      if (added.length >= available) {
        failures.push(
          "A gallery supports at most 500 photos. Remove photos before adding more.",
        );
        break;
      }
      added.push({
        id: crypto.randomUUID(),
        file,
        body: Object.freeze({
          filename: file.name,
          byteSize: file.size,
          mimeType: file.type as CreateGalleryUpload["mimeType"],
          requestId: crypto.randomUUID(),
        }),
        complete: Object.freeze({ requestId: crypto.randomUUID() }),
        stage: "ticket",
        state: "waiting",
        error: "",
        uncertain: false,
        progress: 0,
      });
    }
    queue.current = [...queue.current, ...added];
    if (added.length) onPending(true);
    setRows([...queue.current]);
    setError(failures.join(" "));
  }
  async function send(onlyId?: string) {
    const signal = controller.current?.signal;
    if (!signal || signal.aborted || locked.current || disabled || isBlocked())
      return;
    locked.current = true;
    onRunning(true);
    setRunning(true);
    setError("");
    const batch = queue.current.filter((row) =>
      onlyId ? row.id === onlyId : row.state === "waiting",
    );
    let cursor = 0;
    let stopScheduling = false;
    async function worker() {
      while (!signal!.aborted && !stopScheduling && cursor < batch.length) {
        const initial = batch[cursor++];
        if (!initial) return;
        let row = queue.current.find((item) => item.id === initial.id);
        if (!row) continue;
        patch(row.id, { state: "sending", error: "" });
        try {
          if (row.stage !== "complete") {
            const ticket = await api.upload(galleryId, row.body, signal!);
            if (signal!.aborted) return;
            patch(row.id, { photoId: ticket.photo.id });
            row = queue.current.find((item) => item.id === initial.id)!;
            if (ticket.photo.status === "READY") {
              patch(row.id, { state: "ready", file: null, uncertain: false, progress: 100 });
              onChange();
              continue;
            }
            if (
              ticket.photo.status === "FAILED" ||
              ticket.photo.status === "CANCELLED"
            )
              throw new ApiError(
                "This server photo cannot resume. Remove it from the gallery before uploading again.",
                422,
              );
            if (ticket.photo.status !== "PROCESSING") {
              const uploadUrl = privateUploadUrl(ticket.uploadUrl || null);
              if (!uploadUrl || !row.file)
                throw new ApiError(
                  "A valid private upload ticket was not returned. Retry the same request.",
                  200,
                );
              patch(row.id, { stage: "put" });
              await putPhoto(uploadUrl, ticket.headers, row.file, signal!, (progress) => patch(row!.id, { progress }));
              if (signal!.aborted) return;
              patch(row.id, { progress: 100 });
            }
            patch(row.id, { stage: "complete" });
            row = queue.current.find((item) => item.id === initial.id)!;
          }
          const photo = await api.complete(
            galleryId,
            row.photoId!,
            row.complete,
            signal!,
          );
          if (signal!.aborted) return;
          if (photo.id !== row.photoId)
            throw new ApiError("The uploaded photo could not be confirmed.", 200);
          if (photo.status === "FAILED" || photo.status === "CANCELLED")
            throw new ApiError(
              "The photo could not be processed. Remove this photo and try another image.",
              422,
            );
          patch(row.id, {
            state: photo.status === "READY" ? "ready" : "processing",
            progress: 100,
            file: null,
            uncertain: false,
          });
          onChange();
        } catch (failure) {
          if (signal!.aborted) return;
          if (accessError(failure)) {
            invalidate(failure);
            stopScheduling = true;
            return;
          }
          const conflict = failure instanceof ApiError && failure.status === 409;
          const uncertain = uncertainError(failure);
          patch(initial.id, {
            state: "error",
            error: errorMessage(failure),
            uncertain,
          });
          onChange();
          if (conflict) onConflict();
          // Started uploads can finish, but no new request starts after a conflict
          // or an unconfirmed write. Each row keeps its exact idempotency keys.
          if (conflict || uncertain) stopScheduling = true;
        }
      }
    }
    try {
      await Promise.all(
        Array.from({ length: batch.length > 2 ? 3 : 1 }, () => worker()),
      );
    } finally {
      locked.current = false;
      if (!signal.aborted) {
        onRunning(
          queue.current.some((row) => row.state === "error" && row.uncertain),
        );
        setRunning(false);
      }
    }
  }
  const uploadedCount = rows.filter(
    (row) => row.state === "ready" || row.state === "processing" || photoMap.get(row.photoId || "")?.status === "READY",
  ).length;
  const errorCount = rows.filter((row) => row.state === "error").length;
  return (
    <section
      className="rounded-3xl border border-border-button-default bg-background-primary-default p-5 sm:p-6"
      aria-labelledby="gallery-upload-heading"
      aria-busy={running}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <h2 id="gallery-upload-heading" className="text-title-3-semibold text-text-primary">Add photos</h2>
          <p className="text-body-2-regular text-text-secondary">
            Choose JPEG, PNG or WebP files, up to 15 MB each. Your originals stay private; clients see optimized previews.
          </p>
        </div>
        <span className="rounded-full border border-border-button-default bg-background-secondary-default px-3 py-1 text-caption-1-semibold text-text-secondary">
          {photoCount} / {MAX_GALLERY_PHOTOS} photos
        </span>
      </div>
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        aria-label="Choose gallery photos"
        disabled={disabled || running || unconfirmed || photoCount >= MAX_GALLERY_PHOTOS}
        onChange={(event) => {
          add(event.target.files);
          event.target.value = "";
        }}
      />
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button
          color="secondary"
          isDisabled={disabled || running || unconfirmed || photoCount >= MAX_GALLERY_PHOTOS}
          onPress={() => input.current?.click()}
        >
          Choose photos
        </Button>
        <Button
          isDisabled={disabled || running || unconfirmed || !rows.some((row) => row.state === "waiting")}
          isLoading={running}
          onPress={() => void send()}
        >
          Upload queued photos
        </Button>
        {rows.length > 0 && (
          <p role="status" className="text-body-2-medium text-text-secondary">
            {uploadedCount} of {rows.length} sent{errorCount ? ` | ${errorCount} need attention` : ""}
          </p>
        )}
      </div>
      {error && <p role="alert" className="mt-3 text-body-2-medium text-text-error-primary">{error}</p>}
      {rows.length > 0 && (
        <ol className="mt-5 space-y-2" data-gallery-upload-queue aria-label="Gallery upload queue">
          {rows.map((row) => {
            const server = photoMap.get(row.photoId || "");
            const ready = row.state === "ready" || server?.status === "READY";
            const failed = server?.status === "FAILED" || server?.status === "CANCELLED";
            const label = ready
              ? "Ready"
              : failed
                ? "Processing failed — remove the server photo below"
                : row.state === "processing"
                  ? "Processing — not ready yet"
                  : row.state === "sending"
                    ? "Uploading"
                    : row.state === "waiting"
                      ? "Queued — not uploaded"
                      : row.uncertain
                        ? "Result unconfirmed — exact retry required"
                        : "Upload needs attention";
            return (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-button-default bg-background-secondary-default p-3">
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-body-2-medium text-text-primary" title={row.body.filename}>{row.body.filename}</strong>
                  <p role="status" className="text-caption-1-regular text-text-secondary">{label}</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background-tertiary-default" role="progressbar" aria-label={`${row.body.filename} upload progress`} aria-valuenow={row.progress} aria-valuemin={0} aria-valuemax={100}><span className="block h-full rounded-full bg-accent-600 transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${row.progress}%` }} /></div>
                  {row.error && <p className="text-caption-1-regular text-text-error-primary">{row.error}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.state === "error" && !ready && !failed && (
                    <Button color="secondary" isDisabled={disabled || running} onPress={() => void send(row.id)}>
                      Retry same upload
                    </Button>
                  )}
                  {!running && (
                    <Button
                      color="tertiary"
                      isDisabled={disabled}
                      onPress={() => {
                        if (isBlocked() || locked.current) return;
                        queue.current = queue.current.filter((item) => item.id !== row.id);
                        setRows([...queue.current]);
                        onChange();
                      }}
                    >
                      Remove from queue
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-4 text-caption-1-regular text-text-tertiary">
        Large batches upload up to three photos at once. Keep this tab open until they are sent, then wait for Ready before publishing. Removing a queue item does not remove its server photo.
      </p>
    </section>
  );
}
