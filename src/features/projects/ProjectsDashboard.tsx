/* eslint-disable @next/next/no-img-element -- Signed private cover previews. */
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/base/buttons/button";
import { ButtonLink } from "@/components/base/buttons/boardui-button";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { errorMessage } from "@/lib/api-client";
import {
  RiAddLine,
  RiArrowRightLine,
  RiBookOpenLine,
  RiLoader4Line,
} from "@remixicon/react";
import { storefrontUrl } from "@/lib/config";
import {
  SessionGate,
  useStudioSession,
} from "@/features/session/SessionProvider";
import { AlbumActions } from "./AlbumActions";
import { albumAction, albumStatus } from "./album-state";
import { occasions, projects, type ProjectList } from "./api";

function AlbumList({
  archived,
  trash,
  initial,
}: {
  archived: boolean;
  trash: boolean;
  initial?: ProjectList;
}) {
  const [notice, setNotice] = useState("");
  const [data, setData] = useState<ProjectList | null>(initial ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    if (initial && !retry) return () => abort.abort();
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
  }, [archived, trash, retry, initial]);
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
        <div className="studio-dashboard-loading" role="status">
          <RiLoader4Line
            className="animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          <p>Finding your albums…</p>
        </div>
      )}
      {data?.items.length === 0 && (
        <div className="studio-dashboard-empty">
          <span aria-hidden="true" className="studio-empty-icon">
            <RiBookOpenLine />
          </span>
          <h3>
            {trash
              ? "Trash is empty"
              : archived
                ? "No archived albums"
                : "Your next album starts here"}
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
      <div className="studio-album-grid">
        {data?.items.map((project) => {
          const action = albumAction(project);
          const content = (
            <>
              <div className="studio-album-cover" aria-hidden="true">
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
                    <RiBookOpenLine className="studio-cover-glyph" />
                    <span>ALBUMO STUDIO</span>
                    <strong>{project.title}</strong>
                    <small>No cover preview yet</small>
                  </>
                )}
              </div>
              <div className="studio-album-copy">
                <span className="album-status">{albumStatus(project)}</span>
                <h3>{project.title}</h3>
                <p>{occasions[project.occasion]}</p>
              </div>
            </>
          );
          return (
            <article className="studio-album-card" key={project.id}>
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
                  <a href={action.href} className="studio-action-link">
                    {action.label}
                    <RiArrowRightLine aria-hidden="true" className="size-4" />
                  </a>
                ) : (
                  <Link href={action.href} className="studio-action-link">
                    {action.label}
                    <RiArrowRightLine aria-hidden="true" className="size-4" />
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
export function ProjectsDashboard({
  initial,
}: {
  initial?: { user: { id: string }; data: ProjectList };
}) {
  const { session } = useStudioSession();
  const initialAlbums =
    initial &&
    (session.state === "loading" ||
      (session.state === "ready" && session.user.id === initial.user.id))
      ? initial.data
      : undefined;
  const [shelf, setShelf] = useState<"active" | "archived" | "trash">("active");
  const archived = shelf === "archived";
  return (
    <section
      id="my-albums"
      className="album-shelf studio-dashboard"
      aria-labelledby="albums-title"
    >
      <header className="studio-dashboard-heading">
        <div>
          <span className="studio-eyebrow">Your creative home</span>
          <h1 id="albums-title">Your albums</h1>
          <p>
            A place for every story. Pick up where you left off, or start
            something new.
          </p>
        </div>
        <ButtonLink
          href={storefrontUrl("/products")}
          className="studio-new-album"
          leadingIcon={RiAddLine}
        >
          New album
        </ButtonLink>
      </header>
      <SessionGate initialUser={initial?.user}>
        <SegmentedControl
          className="project-tabs"
          aria-label="Album shelf"
          selectedKeys={[shelf]}
          onSelectionChange={(keys) => {
            const selected = [...keys][0];
            if (
              selected === "active" ||
              selected === "archived" ||
              selected === "trash"
            )
              setShelf(selected);
          }}
        >
          <SegmentedControlItem id="active">My albums</SegmentedControlItem>
          <SegmentedControlItem id="archived">Archived</SegmentedControlItem>
          <SegmentedControlItem id="trash">Trash</SegmentedControlItem>
        </SegmentedControl>
        {shelf === "trash" && (
          <p className="trash-description">
            Albums are permanently deleted after 15 days. Order records and
            files needed for fulfilment are retained.
          </p>
        )}
        <AlbumList
          key={shelf}
          archived={archived}
          trash={shelf === "trash"}
          initial={shelf === "active" ? initialAlbums : undefined}
        />
      </SessionGate>
    </section>
  );
}
