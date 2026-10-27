"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { designAction } from "./album-state";
import Link from "next/link";
import { Button } from "@/components/base/buttons/button";
import { ApiError, errorMessage } from "@/lib/api-client";
import { projects, type StudioProject } from "./api";
export function AlbumActions({
  project,
  onChange,
}: {
  project: StudioProject;
  onChange: (action: string) => void;
}) {
  const router = useRouter();
  const copyAttempt = useRef<{
    requestId: string;
    baseRevision: number;
    mode: "duplicate" | "reorder";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  async function act(action: "trash" | "restore" | "delete") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await projects.lifecycle(project, action);
      onChange(action);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function copy(mode: "duplicate" | "reorder") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    if (!copyAttempt.current || copyAttempt.current.mode !== mode)
      copyAttempt.current = {
        requestId: crypto.randomUUID(),
        baseRevision: project.revision,
        mode,
      };
    try {
      const result = await projects.copy(project.id, copyAttempt.current);
      router.push(designAction(result).href);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409)
        copyAttempt.current = null;
      setError(errorMessage(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="album-management">
      {project.trashedAt && (
        <Button
          color="secondary"
          isLoading={busy}
          onPress={() => act("restore")}
        >
          Restore album
        </Button>
      )}
      <details className="album-options">
        <summary aria-label={`Album options for ${project.title}`}>
          More options <span aria-hidden="true">···</span>
        </summary>
        {!project.trashedAt ? (
          <>
            <Link href={`/projects/${project.id}`} className="text-link">
              Album details
            </Link>
            <Button
              color="secondary"
              isDisabled={busy}
              onPress={() => copy("duplicate")}
            >
              {busy ? "Working..." : "Duplicate album"}
            </Button>
            {project.order &&
              !["CANCELLED", "PENDING_PAYMENT"].includes(
                project.order.status,
              ) && (
                <Button
                  color="secondary"
                  isDisabled={busy}
                  onPress={() => copy("reorder")}
                >
                  Reorder this album
                </Button>
              )}
            <p>
              A separate copy with ready photos. Reorder uses the design from
              your last order.
            </p>
            <p>
              Trash keeps your album for 15 days. Shared links close and the
              album is removed from your cart.
            </p>
            <Button
              color="tertiary"
              isLoading={busy}
              onPress={() => act("trash")}
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
              </svg>
              Move to Trash
            </Button>
          </>
        ) : (
          <>
            <p>
              Delete this album permanently? This cannot be undone.
              {project.order
                ? " Files attached to your order are retained for fulfilment."
                : ""}
            </p>
            <Button
              color="tertiary"
              isLoading={busy}
              onPress={() => act("delete")}
            >
              Delete permanently
            </Button>
          </>
        )}
      </details>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => onChange("refresh")}
          >
            Refresh albums
          </button>
        </p>
      )}
    </div>
  );
}
