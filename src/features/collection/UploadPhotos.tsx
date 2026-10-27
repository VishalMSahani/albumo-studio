"use client";
import { useEffect, useRef, useState } from "react";
import { useStudioSession } from "@/features/session/SessionProvider";
import {
  loadUploads,
  saveUploads,
  removeUploads,
  uploadScope,
} from "./upload-store";
import { Button } from "@/components/base/buttons/button";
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
}: {
  projectId?: string;
  guestToken?: string;
  onBusy?: (busy: boolean) => void;
  onComplete?: () => void;
  disabled?: boolean;
}) {
  const { session } = useStudioSession();
  const [scope, setScope] = useState("");
  const [restoring, setRestoring] = useState(true);
  const [storageNotice, setStorageNotice] = useState("");
  const [online, setOnline] = useState(true);
  const [rows, setRows] = useState<Upload[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
  const userId = session.state === "ready" ? session.user.id : undefined;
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
            mimeType: row.file.type,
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
          onComplete?.();
        } catch (error) {
          update(row.key, "failed", errorMessage(error));
        }
      }
    } finally {
      lock.current = false;
      setBusy(false);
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
  async function choose(files: FileList | null) {
    if (!files || lock.current || busy || disabled || restoring) return;
    setError("");
    if (files.length > 100) {
      setError("Choose up to 100 photos at a time.");
      return;
    }
    const valid: Upload[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(files).slice(0, 100)) {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size < 1 ||
        file.size > 15 * 1024 * 1024
      )
        rejected.push(file.name);
      else
        valid.push({
          key: crypto.randomUUID(),
          file,
          state: "waiting",
          message: "Waiting",
        });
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
        `${rejected.length} photo(s) skipped. Choose JPEG, PNG or WebP, up to 15 MB each. Export HEIC photos as JPEG first.`,
      );
  }
  return (
    <section className="upload-panel" aria-label="Upload photos">
      <span className="upload-symbol" aria-hidden="true">
        ＋
      </span>
      <h2>Add your photos</h2>
      <p>JPEG, PNG or WebP · up to 15 MB each.</p>
      <label className="upload-picker">
        {busy ? "Uploading…" : "Choose photos"}
        <input
          aria-label="Choose photos"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={busy || disabled || restoring}
          onChange={(event) => {
            choose(event.target.files);
            event.target.value = "";
          }}
        />
      </label>
      {!online && (
        <p role="status">
          Offline. Uploads resume when your connection returns.
        </p>
      )}
      {restoring && <p role="status">Checking unfinished uploads...</p>}
      {storageNotice && <p role="status">{storageNotice}</p>}
      {error && <p role="alert">{error}</p>}
      {rows.length > 0 && (
        <p role="status">
          {rows.filter((r) => r.state === "sent").length} of {rows.length}{" "}
          uploaded
        </p>
      )}
      {rows.length > 0 && (
        <div className="upload-queue" aria-live="polite">
          {rows.map((row) => (
            <div key={row.key}>
              <span>{row.file.name}</span>
              <small>{row.message}</small>
            </div>
          ))}
        </div>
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
      <p className="text-sm text-muted">
        Unfinished photos resume on this device. Recovery lasts 24 hours;
        expired files are cleared next time you open uploads. Guest recovery
        needs this browser tab and an active invitation.
      </p>
    </section>
  );
}
