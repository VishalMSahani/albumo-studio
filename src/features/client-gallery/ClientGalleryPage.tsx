"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClientGallery,
  GalleryPhoto,
} from "../../../../packages/gallery-contracts/index";
import { Button } from "@/components/base/buttons/button";
import { ApiError, errorMessage } from "@/lib/api-client";
import { clientGalleryApi, galleryTokenPattern } from "./api";
import {
  createSelectionWorkflow,
  orderedPhotoIds,
  samePhotoIds,
} from "./selection-workflow";
import styles from "./client-gallery.module.css";

type Action = "save" | "submit";
export default function ClientGalleryPage({ shareId }: { shareId: string }) {
  const [access, setAccess] = useState<{ id: string; token: string } | null>(
    null,
  );
  useEffect(() => {
    let alive = true;
    const read = () => {
      if (alive)
        setAccess({ id: shareId, token: window.location.hash.slice(1) });
    };
    queueMicrotask(read);
    window.addEventListener("hashchange", read);
    return () => {
      alive = false;
      window.removeEventListener("hashchange", read);
    };
  }, [shareId]);
  if (!access || access.id !== shareId)
    return <GalleryMessage title="Opening your gallery…" />;
  if (!galleryTokenPattern.test(access.token))
    return (
      <GalleryMessage
        title="Open your complete gallery link"
        message="Use the original link sent by your photographer. It includes the private access code after the # sign."
      />
    );
  return (
    <GalleryView
      key={`${shareId}:${access.token}`}
      shareId={shareId}
      token={access.token}
    />
  );
}
function GalleryMessage({
  title,
  message,
  retry,
}: {
  title: string;
  message?: string;
  retry?: () => void;
}) {
  return (
    <main id="main" className={styles.page}>
      <div className={styles.message}>
        <p className={styles.eyebrow}>Private photo gallery</p>
        <h1>{title}</h1>
        {message ? (
          <p>{message}</p>
        ) : (
          <p role="status">Checking the latest gallery and selection.</p>
        )}
        {retry && (
          <Button color="secondary" onPress={retry}>
            Try again
          </Button>
        )}
      </div>
    </main>
  );
}
function PhotoCard({
  photo,
  selected,
  muted,
  disabled,
  onToggle,
}: {
  photo: GalleryPhoto;
  selected: boolean;
  muted: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <article className={`min-w-0 overflow-hidden rounded-xl border bg-background-primary-default transition-[opacity,border-color,box-shadow] duration-200 motion-reduce:transition-none ${selected ? "border-accent-600 ring-2 ring-accent-600" : "border-border-button-default"} ${muted ? "opacity-55" : "opacity-100"}`} data-selected={selected || undefined}>
      <div className="relative aspect-square overflow-hidden bg-background-secondary-default">
        {failed ? (
          <p>Preview unavailable. Refresh the gallery to try again.</p>
        ) : (
          // Private signed previews must not pass through a public image optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={photo.thumbnailUrl || photo.previewUrl}
            src={photo.thumbnailUrl || photo.previewUrl!}
            alt={photo.filename}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            className="h-full w-full object-cover"
            onError={() => setFailed(true)}
          />
        )}
        {selected && <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-accent-600 text-foreground-full shadow-sm" aria-hidden="true">✓</span>}
      </div>
      <label className="flex min-w-0 items-center justify-between gap-2 px-2.5 py-2 text-caption-1-medium text-text-primary focus-within:ring-2 focus-within:ring-border-focus-ring sm:px-3">
        <span className="truncate" title={photo.filename}>{photo.filename}</span>
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-accent-600"
          aria-label={`Select ${photo.filename}`}
          checked={selected}
          disabled={disabled}
          onChange={onToggle}
        />
      </label>
      {photo.previewUrl && (
        <a
          className="inline-flex px-2.5 pb-2 text-caption-1-medium text-accent-600 underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring sm:px-3"
          href={photo.previewUrl}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          aria-label={`View larger preview of ${photo.filename}`}
        >
          View larger preview
        </a>
      )}
    </article>
  );
}
function GalleryView({ shareId, token }: { shareId: string; token: string }) {
  const [password, setPassword] = useState("");
  const [passwordEntry, setPasswordEntry] = useState("");
  const [passwordAttempt, setPasswordAttempt] = useState(0);
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [data, setData] = useState<ClientGallery | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState(false);
  const [busy, setBusy] = useState<Action | null>(null);
  const [pending, setPending] = useState<Action | null>(null);
  const [review, setReview] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<ClientGallery | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const lifetime = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const current = useRef<ClientGallery | null>(null);
  const choices = useRef<string[]>([]);
  const lock = useRef(false);
  const reviewPanel = useRef<HTMLElement | null>(null);
  const [workflow] = useState(() => createSelectionWorkflow());
  const apply = useCallback(
    (snapshot: ClientGallery, ids = snapshot.selection.photoIds) => {
      current.current = snapshot;
      choices.current = orderedPhotoIds(ids);
      setData(snapshot);
      setSelected(choices.current);
    },
    [],
  );
  const loseAccess = useCallback(() => {
    current.current = null;
    choices.current = [];
    workflow.reset();
    setData(null);
    setSelected([]);
    setLatest(null);
    setPending(null);
    setReview(false);
    setUnavailable(true);
  }, [workflow]);
  const load = useCallback(async () => {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || lock.current) return;
    const request = ++generation.current;
    try {
      const snapshot = await clientGalleryApi.get(shareId, token, signal, password);
      if (signal.aborted || request !== generation.current) return;
      setError("");
      setPasswordRequired(false);
      setPasswordEntry("");
      setUnavailable(false);
      const previous = current.current;
      if (snapshot.selection.status === "SUBMITTED" || !previous) {
        apply(snapshot);
        workflow.reset();
        setPending(null);
        setConflict(false);
        setLatest(null);
        setReview(false);
      } else if (
        snapshot.selection.version !== previous.selection.version ||
        snapshot.gallery.version !== previous.gallery.version
      ) {
        setLatest(snapshot);
        setConflict(true);
        setNotice("");
      } else {
        apply(snapshot, choices.current);
      }
    } catch (failure) {
      if (signal.aborted || request !== generation.current) return;
      if (failure instanceof ApiError && ["GALLERY_PASSWORD_REQUIRED", "GALLERY_PASSWORD_INVALID"].includes(failure.code || "")) {
        setPasswordRequired(true);
        setError(failure.code === "GALLERY_PASSWORD_INVALID" ? "That password didn’t match. Please try again." : "Enter the gallery password your photographer shared with you.");
        return;
      }
      if (
        failure instanceof ApiError &&
        [401, 403, 404, 410].includes(failure.status)
      )
        loseAccess();
      setError(errorMessage(failure));
    }
  }, [shareId, token, password, passwordAttempt, apply, workflow, loseAccess]);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load();
    });
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  useEffect(() => {
    if (review) reviewPanel.current?.focus();
  }, [review]);
  const changed = data
    ? !samePhotoIds(selected, data.selection.photoIds)
    : false;
  useEffect(() => {
    if (!changed && !pending && !busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed, pending, busy]);

  async function perform(action: Action) {
    const snapshot = current.current,
      signal = lifetime.current?.signal;
    if (
      !snapshot ||
      !signal ||
      signal.aborted ||
      lock.current ||
      conflict ||
      latest
    )
      return;
    lock.current = true;
    generation.current++;
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const selection = await workflow.run(
        action,
        shareId,
        token,
        snapshot,
        choices.current,
        signal,
        password,
      );
      if (signal.aborted) return;
      apply({ ...snapshot, selection });
      setPending(null);
      setReview(false);
      setNotice(
        selection.status === "SUBMITTED"
          ? "Your final selection has been sent to your photographer."
          : "Your selection is saved.",
      );
    } catch (failure) {
      if (signal.aborted) return;
      const acknowledged = workflow.acknowledged();
      if (acknowledged)
        apply({ ...snapshot, selection: acknowledged }, choices.current);
      if (
        failure instanceof ApiError &&
        [401, 403, 404, 410].includes(failure.status)
      )
        loseAccess();
      else if (failure instanceof ApiError && failure.status === 409) {
        setConflict(true);
        setPending(null);
      } else if (
        !(failure instanceof ApiError) ||
        failure.status < 400 ||
        failure.status >= 500
      )
        setPending(action);
      else setPending(null);
      setError(errorMessage(failure));
    } finally {
      if (!signal.aborted) {
        lock.current = false;
        setBusy(null);
      }
    }
  }
  function resolve(useMine: boolean) {
    if (!latest) return;
    const ids = useMine
      ? choices.current.filter((id) =>
          latest.photos.some((photo) => photo.id === id),
        )
      : latest.selection.photoIds;
    workflow.reset();
    apply(latest, ids);
    setLatest(null);
    setConflict(false);
    setPending(null);
    setReview(false);
    setError("");
    setNotice(
      useMine
        ? "Your choices are kept. Save them to replace the latest draft."
        : "The latest saved selection is loaded.",
    );
  }
  if (!data && passwordRequired)
    return (
      <main id="main" className="mx-auto flex min-h-screen max-w-lg items-center px-5 py-12">
        <form className="w-full rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-sm sm:p-9" onSubmit={(event) => { event.preventDefault(); if (passwordEntry.length >= 8) { setPassword(passwordEntry); setPasswordAttempt((value) => value + 1); } }}>
          <p className="text-caption-1-medium uppercase tracking-widest text-text-secondary">Private photo gallery</p>
          <h1 className="mt-3 text-display-xs text-text-primary">Enter your gallery password</h1>
          <p className="mt-3 text-body-2-regular text-text-secondary">Your photographer shared a password along with this link.</p>
          <label className="mt-6 block text-body-2-medium text-text-primary" htmlFor="gallery-password">Gallery password</label>
          <input id="gallery-password" type="password" autoComplete="off" minLength={8} maxLength={128} required value={passwordEntry} onChange={(event) => setPasswordEntry(event.target.value)} className="mt-2 w-full rounded-xl border border-border-button-default bg-background-primary-default px-4 py-3 text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" />
          {error && <p className="mt-3 text-body-2-regular text-text-error-primary" role="alert">{error}</p>}
          <Button className="mt-6 w-full" color="dark" type="submit">Open gallery</Button>
        </form>
      </main>
    );
  if (!data)
    return (
      <GalleryMessage
        title={
          unavailable
            ? "This gallery link is unavailable"
            : error
              ? "We couldn’t open your gallery"
              : "Opening your gallery…"
        }
        message={
          unavailable
            ? "It may have expired, been closed or had access removed. Ask your photographer for a current link."
            : error || undefined
        }
        retry={unavailable ? undefined : error ? () => void load() : undefined}
      />
    );
  const submitted = data.selection.status === "SUBMITTED";
  const disabled = !!busy || !!pending || conflict || !!latest || submitted;
  const visible = filter
    ? data.photos.filter((photo) => selected.includes(photo.id))
    : data.photos;
  return (
    <main id="main" className={styles.page}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-button-default py-3 text-caption-1-medium text-text-secondary">
        <p className="truncate text-body-2-semibold text-text-primary">{data.gallery.studioName}</p>
        <span>Private gallery</span>
      </header>
      <section className="py-5 sm:py-7" aria-labelledby="gallery-title">
        <p className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">Photo selection</p>
        <h1 id="gallery-title" className="mt-2 text-title-1-medium text-text-primary">{data.gallery.title}</h1>
        <p className="mt-2 max-w-2xl text-body-2-regular text-text-secondary">
          {submitted
            ? "Your photographer has your final selection. You can review it here."
            : "Choose the photographs you’d love in your album. Save your progress, then submit your final selection."}
        </p>
      </section>
      {error && (
        <p className={styles.notice} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {(conflict || latest) && (
        <section
          className={styles.conflict}
          aria-labelledby="selection-conflict"
        >
          <h2 id="selection-conflict">Review the latest selection</h2>
          <p>
            Your gallery or selection changed in another window. Your{" "}
            {selected.length} choices are kept on this page.
          </p>
          {latest ? (
            <>
              <p>
                The latest saved draft contains{" "}
                {latest.selection.photoIds.length} photos. Keeping your choices
                will replace that draft when you save.
              </p>
              <div className={styles.actions}>
                <Button color="secondary" onPress={() => resolve(false)}>
                  Use latest saved selection
                </Button>
                <Button color="dark" onPress={() => resolve(true)}>
                  Keep my choices
                </Button>
              </div>
            </>
          ) : (
            <Button color="secondary" onPress={() => void load()}>
              Load latest selection
            </Button>
          )}
        </section>
      )}
      {pending && !conflict && (
        <section className={styles.conflict}>
          <h2>
            Confirm your {pending === "save" ? "saved selection" : "submission"}
          </h2>
          <p>
            The response was interrupted. Your choices are locked so the same
            request can be retried safely.
          </p>
          <Button
            color="dark"
            isLoading={!!busy}
            onPress={() => void perform(pending)}
          >
            Retry {pending === "save" ? "save" : "submission"}
          </Button>
        </section>
      )}
      <div className={styles.toolbar}>
        <p aria-live="polite">
          <strong>{selected.length}</strong> selected · {data.photos.length}{" "}
          photos{submitted ? " · Final selection" : ""}
        </p>
        <div className={styles.actions}>
          <Button
            color="tertiary"
            aria-pressed={filter}
            onPress={() => setFilter((value) => !value)}
          >
            {filter ? "Show all photos" : "Show selected photos"}
          </Button>
          <Button
            color="tertiary"
            isDisabled={!!busy}
            onPress={() => void load()}
          >
            Refresh gallery
          </Button>
        </div>
      </div>
      {!visible.length && (
        <p className={styles.empty}>
          {filter
            ? "No photos selected yet. Show all photos to choose your favourites."
            : "No photos are available in this gallery."}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2.5 py-4 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5">
        {visible.map((photo) => (
          <PhotoCard
            key={`${photo.id}:${photo.previewUrl}`}
            photo={photo}
            selected={selected.includes(photo.id)}
            muted={submitted && !selected.includes(photo.id)}
            disabled={disabled}
            onToggle={() => {
              if (lock.current || disabled) return;
              const next = choices.current.includes(photo.id)
                ? choices.current.filter((id) => id !== photo.id)
                : [...choices.current, photo.id];
              choices.current = orderedPhotoIds(next);
              setSelected(choices.current);
              setNotice("");
            }}
          />
        ))}
      </div>
      {review && !submitted && (
        <section
          className={styles.review}
          ref={reviewPanel}
          tabIndex={-1}
          aria-labelledby="final-selection-title"
        >
          <h2 id="final-selection-title">
            Submit these {selected.length} photos?
          </h2>
          <p>
            Your photographer will use this as your final selection. It cannot
            be edited after submission. Any unsaved choices will be saved first.
          </p>
          <div className={styles.actions}>
            <Button
              color="secondary"
              isDisabled={!!busy || !!pending}
              onPress={() => setReview(false)}
            >
              Keep choosing
            </Button>
            <Button
              color="dark"
              isDisabled={disabled || !selected.length}
              isLoading={busy === "submit"}
              onPress={() => void perform("submit")}
            >
              Submit final selection
            </Button>
          </div>
        </section>
      )}
      {!submitted && (
        <div className={styles.bottom}>
          <p>
            {selected.length} photos selected{" "}
            <span>
              {pending
                ? "Awaiting confirmation"
                : changed
                  ? "Unsaved changes"
                  : "Saved draft"}
            </span>
          </p>
          <div className={styles.actions}>
            <Button
              color="secondary"
              isDisabled={disabled || !changed}
              isLoading={busy === "save"}
              onPress={() => void perform("save")}
            >
              Save selection
            </Button>
            <Button
              color="dark"
              isDisabled={disabled || !selected.length || review}
              onPress={() => setReview(true)}
            >
              Review & submit
            </Button>
          </div>
        </div>
      )}
      <footer className={styles.footer}>
        Shared privately by {data.gallery.studioName}. Originals are not
        available through this selection link.
      </footer>
    </main>
  );
}
