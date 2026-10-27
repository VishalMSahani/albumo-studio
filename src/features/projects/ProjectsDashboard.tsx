/* eslint-disable @next/next/no-img-element -- Signed private cover previews. */
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/base/buttons/button";
import { errorMessage } from "@/lib/api-client";
import { ui } from "@/lib/ui";
import { storefrontUrl } from "@/lib/config";
import { SessionGate } from "@/features/session/SessionProvider";
import { AlbumActions } from "./AlbumActions";
import { albumAction, albumStatus } from "./album-state";
import { occasions, projects, type ProjectList } from "./api";

function AlbumList({ archived, trash }: { archived: boolean; trash: boolean }) {
  const [notice, setNotice] = useState("");
  const [data, setData] = useState<ProjectList | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    projects
      .list(archived, undefined, abort.signal, trash)
      .then((result) => {
        if (!abort.signal.aborted) {
          setData(result);
          setError("");
        }
      })
      .catch((error) => {
        if (!abort.signal.aborted) setError(errorMessage(error));
      });
    return () => abort.abort();
  }, [archived, trash, retry]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible")
        setRetry((value) => value + 1);
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  async function more() {
    if (!data?.nextCursor || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const requestController = controller.current;
    try {
      const next = await projects.list(
        archived,
        data.nextCursor,
        requestController?.signal,
        trash,
      );
      if (
        !requestController?.signal.aborted &&
        requestController === controller.current
      )
        setData({
          items: [...data.items, ...next.items],
          nextCursor: next.nextCursor,
        });
    } catch (error) {
      if (
        !requestController?.signal.aborted &&
        requestController === controller.current
      )
        setError(errorMessage(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      {notice && (
        <p role="status" className="project-feedback">
          {notice}
        </p>
      )}
      {error && (
        <div className="project-message" role="alert">
          <p>{error}</p>
          <Button
            color="secondary"
            onPress={() => {
              setError("");
              setRetry((value) => value + 1);
            }}
          >
            Retry loading
          </Button>
        </div>
      )}
      {!data && !error && (
        <p className="project-message" role="status">
          Finding your albums…
        </p>
      )}
      {data?.items.length === 0 && (
        <div className="project-message empty-projects">
          <span aria-hidden="true" className="empty-album">
            ♡
          </span>
          <h3>
            {archived ? "No archived albums" : "Your next album starts here"}
          </h3>
          <p>
            {trash
              ? "Albums in Trash can be restored for 15 days."
              : archived
                ? "Archived albums can be restored anytime."
                : "Choose an album, add your photos and make it yours."}
          </p>
        </div>
      )}
      <div className="project-grid">
        {data?.items.map((project) => {
          const action = albumAction(project);
          const content = (
            <>
              <div
                className={`project-cover occasion-${project.occasion.toLowerCase()}`}
                aria-hidden="true"
              >
                {project.coverPreviewUrl ? (
                  <img
                    className="shelf-cover-photo"
                    src={project.coverPreviewUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <>
                    <span>ALBUMO</span>
                    <strong>{project.title}</strong>
                  </>
                )}
              </div>
              <div className="project-card-copy">
                <span className="album-status">{albumStatus(project)}</span>
                <h3>{project.title}</h3>
                <p>{occasions[project.occasion]}</p>
              </div>
            </>
          );
          return (
            <article className="project-card" key={project.id}>
              {trash ? (
                content
              ) : action.external ? (
                <a href={action.href}>{content}</a>
              ) : (
                <Link href={action.href}>{content}</Link>
              )}
              <div className="shelf-card-actions">
                {trash ? (
                  <p className="trash-deadline">
                    Deletes{" "}
                    {new Date(project.deleteAfter!).toLocaleDateString(
                      "en-IN",
                      { day: "numeric", month: "short" },
                    )}
                  </p>
                ) : action.external ? (
                  <a href={action.href} className={ui.button}>
                    {action.label}
                  </a>
                ) : (
                  <Link href={action.href} className={ui.button}>
                    {action.label}
                  </Link>
                )}
                {project.inCart && project.cartNeedsUpdate && (
                  <p>Your cart holds an earlier saved version.</p>
                )}
                {project.inCart && project.order && (
                  <p>A previous order is saved in your account.</p>
                )}
                <AlbumActions
                  project={project}
                  onChange={(action) => {
                    setNotice(
                      action === "trash"
                        ? "Moved to Trash. You can restore it for 15 days."
                        : action === "restore"
                          ? "Album restored."
                          : action === "delete"
                            ? "Album deleted. Storage cleanup is queued."
                            : "Albums refreshed.",
                    );
                    setError("");
                    setRetry((value) => value + 1);
                  }}
                />
              </div>
            </article>
          );
        })}
      </div>
      {data?.nextCursor && (
        <div className="mt-6">
          <Button color="secondary" onPress={more} isLoading={busy}>
            More albums
          </Button>
        </div>
      )}
    </>
  );
}
export function ProjectsDashboard() {
  const [shelf, setShelf] = useState<"active" | "archived" | "trash">("active");
  const archived = shelf === "archived";
  return (
    <section
      id="my-albums"
      className="album-shelf"
      aria-labelledby="albums-title"
    >
      <div className="section-heading">
        <h1 id="albums-title">Your albums</h1>
        <a href={storefrontUrl("/products")} className={ui.button}>
          + New album
        </a>
      </div>
      <SessionGate>
        <div className="project-tabs" role="group" aria-label="Album shelf">
          <Button
            color={shelf === "active" ? "secondary" : "tertiary"}
            aria-pressed={shelf === "active"}
            onPress={() => setShelf("active")}
          >
            My albums
          </Button>
          <Button
            color={archived ? "secondary" : "tertiary"}
            aria-pressed={archived}
            onPress={() => setShelf("archived")}
          >
            Archived
          </Button>
          <Button
            color={shelf === "trash" ? "secondary" : "tertiary"}
            aria-pressed={shelf === "trash"}
            onPress={() => setShelf("trash")}
          >
            Trash
          </Button>
        </div>
        {shelf === "trash" && (
          <p className="trash-description">
            Albums are permanently deleted after 15 days. Order records and
            files needed for fulfilment are retained.
          </p>
        )}
        <AlbumList key={shelf} archived={archived} trash={shelf === "trash"} />
      </SessionGate>
    </section>
  );
}
