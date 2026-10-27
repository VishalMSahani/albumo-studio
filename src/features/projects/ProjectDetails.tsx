"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { ApiError, errorMessage } from "@/lib/api-client";
import { SessionGate } from "@/features/session/SessionProvider";
import { occasions, projects, type Occasion, type StudioProject } from "./api";
import { albumAction, albumStatus, designAction } from "./album-state";
import { AlbumActions } from "./AlbumActions";
import { ui } from "@/lib/ui";
import { useRouter } from "next/navigation";

function Details({ id }: { id: string }) {
  const router = useRouter();
  const [project, setProject] = useState<StudioProject | null>(null);
  const [title, setTitle] = useState("");
  const [occasion, setOccasion] = useState<Occasion>("EVERYDAY");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const lock = useRef(false);
  const preserveInput = useRef(false);
  const dirty =
    !!project &&
    (title.trim() !== project.title || occasion !== project.occasion);
  useEffect(() => {
    const controller = new AbortController();
    projects
      .get(id, controller.signal)
      .then((row) => {
        if (controller.signal.aborted) return;
        setProject(row);
        if (!preserveInput.current) {
          setTitle(row.title);
          setOccasion(row.occasion);
        } else
          setNotice(
            "Latest saved details loaded. Your typed changes are still here; review them before saving.",
          );
        setConflict(false);
        setError("");
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id, reload]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function save(archived?: boolean) {
    if (!project || lock.current || conflict) return;
    if (!title.trim()) {
      setError("Give your album a name first.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const row = await projects.update(id, {
        baseRevision: project.revision,
        ...(archived === undefined
          ? { title: title.trim(), occasion }
          : { archived }),
      });
      setProject(row);
      if (archived === undefined) {
        setTitle(row.title);
        setOccasion(row.occasion);
      }
      setNotice(
        archived === undefined
          ? "Your album details are saved."
          : archived
            ? "Album archived. You can restore it whenever you’re ready."
            : "Welcome back. Your album is on your shelf again.",
      );
    } catch (error) {
      setError(errorMessage(error));
      if (error instanceof ApiError && error.status === 409) setConflict(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void save();
  }
  const action = project ? albumAction(project) : null;
  const edit = project ? designAction(project) : null;
  return (
    <>
      {!project && !error && (
        <p className="project-message" role="status">
          Opening your album…
        </p>
      )}
      {error && (
        <div role="alert" className="project-feedback">
          <p>{error}</p>
          {(conflict || !project) && (
            <Button
              color="secondary"
              onPress={() => {
                preserveInput.current = !!project;
                setReload((value) => value + 1);
              }}
            >
              {conflict ? "Load latest details" : "Try loading again"}
            </Button>
          )}
        </div>
      )}
      {project && (
        <div className="project-detail-grid">
          <div>
            <div
              className={`project-cover detail-cover occasion-${project.occasion.toLowerCase()}`}
              aria-hidden="true"
            >
              <span>ALBUMO</span>
              <strong>{project.title}</strong>
              <i>A story worth keeping.</i>
            </div>
            <p className="project-cover-caption">Placeholder cover</p>
          </div>
          <div className="project-form">
            <div className="project-status">
              <span className="preview-badge">{albumStatus(project)}</span>
              <span>
                Saved{" "}
                {new Date(project.updatedAt).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </span>
            </div>
            <h2 className="album-detail-title">{project.title}</h2>
            <p>{occasions[project.occasion]}</p>
            {!project.trashedAt &&
              !project.archivedAt &&
              action &&
              (action.external ? (
                <a href={action.href} className={ui.button}>
                  {action.label}
                </a>
              ) : (
                <Link href={action.href} className={ui.button}>
                  {action.label}
                </Link>
              ))}
            {!project.trashedAt &&
              !project.archivedAt &&
              (project.inCart || project.order) &&
              edit && (
                <>
                  <p className="text-sm text-muted">
                    Editing this draft does not change an existing cart item or
                    order. Review and add it to cart again to use a new version.
                  </p>
                  {edit.external ? (
                    <a href={edit.href} className="text-link">
                      {edit.label}
                    </a>
                  ) : (
                    <Link href={edit.href} className="text-link">
                      {edit.label}
                    </Link>
                  )}
                </>
              )}
            {project.trashedAt && (
              <p>
                In Trash until{" "}
                {new Date(project.deleteAfter!).toLocaleDateString("en-IN")}.
              </p>
            )}
            {!project.trashedAt && (
              <details className="album-options album-details-form">
                <summary>Album details</summary>
                <form onSubmit={submit} className="grid gap-5">
                  <Input
                    label="Album name"
                    name="title"
                    value={title}
                    onChange={setTitle}
                    maxLength={120}
                    isRequired
                    isDisabled={busy || !!project.archivedAt}
                  />
                  <label className="project-field">
                    Occasion
                    <select
                      name="occasion"
                      value={occasion}
                      onChange={(event) =>
                        setOccasion(event.target.value as Occasion)
                      }
                      disabled={busy || !!project.archivedAt}
                    >
                      {Object.entries(occasions).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!project.archivedAt && (
                    <Button
                      type="submit"
                      isLoading={busy}
                      isDisabled={!dirty || conflict}
                    >
                      Save details
                    </Button>
                  )}
                </form>
                <p className="text-sm text-muted" role="status">
                  {notice || (dirty ? "You have unsaved changes." : "Saved")}
                </p>
                {conflict && (
                  <p className="text-sm text-muted">
                    Your typed changes are preserved. Loading the latest version
                    won’t save over it.
                  </p>
                )}
              </details>
            )}
            {project.archivedAt && !project.trashedAt && (
              <div className="project-archive">
                <p>
                  {project.archivedAt
                    ? "Restore to continue editing."
                    : "You can restore archived albums anytime."}
                </p>
                <Button
                  color="secondary"
                  isDisabled={
                    busy || (dirty && !project.archivedAt) || conflict
                  }
                  onPress={() => save(!project.archivedAt)}
                >
                  {project.archivedAt ? "Restore album" : "Archive album"}
                </Button>
              </div>
            )}
            <AlbumActions
              project={project}
              onChange={(action) => {
                if (action === "trash" || action === "delete") router.push("/");
                else setReload((value) => value + 1);
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
export function ProjectDetails({ id }: { id: string }) {
  return (
    <SessionGate>
      <Details key={id} id={id} />
    </SessionGate>
  );
}
