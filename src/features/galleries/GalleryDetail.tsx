"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  GalleryDetail as Detail,
  GalleryShareResult,
} from "../../../../packages/gallery-contracts/index";
import { Button } from "@/components/base/buttons/button";
import {
  BusinessLoading,
  useBusiness,
} from "@/features/business/BusinessProvider";
import { accessError, businessHref } from "@/features/business/api";
import { ApiError, errorMessage } from "@/lib/api-client";
import { createGalleryApi } from "./api";
import { GalleryAccess } from "./GalleryAccess";
import { GalleryUploads } from "./GalleryUploads";
import {
  canPublish,
  controlledImageUrl,
  galleryDate,
  metadataBaseVersion,
  privateShareToken,
  privateShareUrl,
  selectedPhotoIds,
  validateGalleryFields,
} from "./helpers";
import { MutationFeedback, useGalleryMutation } from "./useGalleryMutation";

export function GalleryDetail({ galleryId }: { galleryId: string }) {
  return (
    <GalleryAccess>
      <GalleryResource key={galleryId} galleryId={galleryId} />
    </GalleryAccess>
  );
}
function GalleryResource({ galleryId }: { galleryId: string }) {
  const { business, invalidate } = useBusiness();
  const api = useMemo(
    () => createGalleryApi(business.businessId),
    [business.businessId],
  );
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const scope = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const validate = useCallback(
    (next: Detail) => {
      if (
        next.gallery.businessId !== business.businessId ||
        next.gallery.id !== galleryId
      )
        throw new ApiError("Gallery ownership could not be confirmed.", 403);
      return next;
    },
    [business.businessId, galleryId],
  );
  const load = useCallback(
    (signal: AbortSignal) => {
      const current = ++generation.current;
      return api
        .detail(galleryId, signal)
        .then((next) => {
          if (signal.aborted || current !== generation.current) return;
          validate(next);
          setDetail((previous) =>
            previous && previous.gallery.version > next.gallery.version
              ? previous
              : next,
          );
          setError("");
        })
        .catch((failure) => {
          if (signal.aborted) return;
          if (accessError(failure)) invalidate(failure);
          else if (current === generation.current)
            setError(errorMessage(failure));
        })
        .finally(() => {
          if (!signal.aborted) setLoading(false);
        });
    },
    [api, galleryId, validate, invalidate],
  );
  useEffect(() => {
    const abort = new AbortController();
    scope.current = abort;
    void load(abort.signal);
    const check = () => {
      if (!document.hidden) void load(abort.signal);
    };
    const timer = window.setInterval(check, 5000);
    window.addEventListener("focus", check);
    return () => {
      abort.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [load]);
  const commit = (next: Detail) => {
    validate(next);
    generation.current++;
    setDetail((previous) =>
      previous && previous.gallery.version > next.gallery.version
        ? previous
        : next,
    );
  };
  const commitShare = (next: GalleryShareResult) => {
    if (
      next.gallery.businessId !== business.businessId ||
      next.gallery.id !== galleryId
    )
      throw new ApiError("Gallery ownership could not be confirmed.", 403);
    generation.current++;
    // Share responses do not include selections/photos. Preserve a newer poll's
    // confirmed selection data instead of replacing it with a captured snapshot.
    setDetail((previous) =>
      previous && previous.gallery.version <= next.gallery.version
        ? { ...previous, gallery: next.gallery, share: next.share }
        : previous,
    );
  };
  const refresh = useCallback(() => {
    if (scope.current) void load(scope.current.signal);
  }, [load]);
  if (loading) return <BusinessLoading label="Loading client gallery…" />;
  if (!detail)
    return (
      <section className="business-notice">
        <h1>Gallery could not be loaded</h1>
        <p role="alert">{error || "Try loading this gallery again."}</p>
        <Button
          color="secondary"
          className="business-button business-secondary"
          onPress={refresh}
        >
          Try again
        </Button>
        <Link href={businessHref("/business/galleries", business.businessId)}>
          Back to galleries
        </Link>
      </section>
    );
  return (
    <>
      <div className="gallery-feedback" aria-live="polite">
        {error && (
          <>
            <p role="alert">Latest gallery refresh failed: {error}</p>
            <Button
              color="secondary"
              className="business-button business-secondary"
              onPress={refresh}
            >
              Refresh gallery
            </Button>
          </>
        )}
      </div>
      <GalleryContent
        detail={detail}
        api={api}
        validate={validate}
        commit={commit}
        commitShare={commitShare}
        refresh={refresh}
      />
    </>
  );
}
function GalleryContent({
  detail,
  api,
  validate,
  commit,
  commitShare,
  refresh,
}: {
  detail: Detail;
  api: ReturnType<typeof createGalleryApi>;
  validate: (next: Detail) => Detail;
  commit: (next: Detail) => void;
  commitShare: (next: GalleryShareResult) => void;
  refresh: () => void;
}) {
  const { business, invalidate } = useBusiness();
  const gallery = detail.gallery;
  const [title, setTitle] = useState(gallery.title);
  const [clientName, setClientName] = useState(gallery.clientName);
  const [formError, setFormError] = useState("");
  const [queuePending, setQueuePending] = useState(false);
  const [uploadRunning, setUploadRunning] = useState(false);
  const [latest, setLatest] = useState<Detail | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [closeConfirmed, setCloseConfirmed] = useState(false);
  const [expiry, setExpiry] = useState("7");
  const [protectLink, setProtectLink] = useState(false);
  const [sharePassword, setSharePassword] = useState("");
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [link, setLink] = useState<{ shareId: string; url: string; password?: string } | null>(
    null,
  );
  const [copyMessage, setCopyMessage] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [selectionShare, setSelectionShare] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const linkInput = useRef<HTMLInputElement | null>(null);
  const scope = useRef<AbortController | null>(null);
  const metadataBaseline = useRef(gallery);
  const uploadGuard = useRef(false);
  const queueGuard = useRef(false);
  const onPending = useCallback((pending: boolean) => {
    queueGuard.current = pending;
    setQueuePending(pending);
  }, []);
  const onRunning = useCallback((running: boolean) => {
    uploadGuard.current = running;
    setUploadRunning(running);
  }, []);
  const mutation = useGalleryMutation();
  useEffect(() => {
    const abort = new AbortController();
    scope.current = abort;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      abort.abort();
      window.clearInterval(timer);
    };
  }, []);
  const draft = gallery.status === "DRAFT";
  const live = gallery.status === "LIVE";
  const blocked = mutation.blocked || uploadRunning;
  const dirty =
    title.trim() !== gallery.title || clientName.trim() !== gallery.clientName;
  const ids = selectedPhotoIds(detail.selections, selectionShare);
  const hasSubmittedSelection = detail.selections.some((selection) => selection.status === "SUBMITTED");
  const visiblePhotos = selectedOnly
    ? detail.photos.filter((photo) => ids.has(photo.id))
    : detail.photos;
  const activeShare =
    live &&
    detail.share &&
    !detail.share.revokedAt &&
    new Date(detail.share.expiresAt).getTime() > now;
  const currentLink =
    activeShare && link && link.shareId === detail.share?.id ? link.url : null;
  function save() {
    const failure = validateGalleryFields(title, clientName);
    setFormError(failure);
    if (blocked || uploadGuard.current || !draft || failure) return;
    const body = Object.freeze({
      title: title.trim(),
      clientName: clientName.trim(),
      baseVersion: metadataBaseVersion(metadataBaseline.current, gallery),
      requestId: crypto.randomUUID(),
    });
    mutation.request({
      label: "Gallery details",
      execute: (signal) => api.update(gallery.id, body, signal),
      accept: (next) => {
        commit(next);
        metadataBaseline.current = next.gallery;
        setTitle(next.gallery.title);
        setClientName(next.gallery.clientName);
      },
    });
  }
  function status(nextStatus: "LIVE" | "CLOSED") {
    if (
      blocked ||
      uploadGuard.current ||
      (nextStatus === "LIVE" &&
        (!canPublish(detail) || dirty || queuePending || queueGuard.current)) ||
      (nextStatus === "CLOSED" && (!live || !closeConfirmed))
    )
      return;
    const body = Object.freeze({
      status: nextStatus,
      baseVersion: gallery.version,
      requestId: crypto.randomUUID(),
    });
    mutation.request({
      label: nextStatus === "LIVE" ? "Gallery publication" : "Gallery closure",
      execute: (signal) => api.status(gallery.id, body, signal),
      accept: commit,
    });
  }
  function review() {
    const signal = scope.current?.signal;
    if (!signal || signal.aborted) return;
    setReviewing(true);
    setLatest(null);
    setReviewError("");
    void api
      .detail(gallery.id, signal)
      .then((next) => {
        if (!signal.aborted) setLatest(validate(next));
      })
      .catch((failure) => {
        if (signal.aborted) return;
        if (accessError(failure)) invalidate(failure);
        else setReviewError(errorMessage(failure));
      })
      .finally(() => {
        if (!signal.aborted) setReviewing(false);
      });
  }
  function share() {
    const days = Number(expiry);
    if (blocked || uploadGuard.current || !live) return;
    if (!Number.isInteger(days) || days < 1 || days > 30) {
      setFormError("Choose a client link expiry from 1 to 30 days.");
      return;
    }
    if (protectLink && (sharePassword.length < 8 || sharePassword.length > 128)) {
      setFormError("Use a gallery password between 8 and 128 characters.");
      return;
    }
    if (detail.share && !replaceConfirmed) {
      setFormError("Confirm replacement of the previous client link first.");
      return;
    }
    setFormError("");
    const body = Object.freeze({
      token: privateShareToken(),
      expiresInDays: days,
      ...(protectLink ? { password: sharePassword } : {}),
      baseVersion: gallery.version,
      requestId: crypto.randomUUID(),
    });
    mutation.request({
      label: "Private client link",
      execute: (signal) => api.share(gallery.id, body, signal),
      accept: (next: GalleryShareResult) => {
        const url = privateShareUrl(
          window.location.origin,
          next.share.id,
          body.token,
        );
        commitShare(next);
        setLink({ shareId: next.share.id, url, password: body.password });
        setSharePassword("");
        setReplaceConfirmed(false);
        setCopyMessage("");
      },
    });
  }
  async function copy() {
    if (!currentLink) return;
    try {
      await navigator.clipboard.writeText(`Your Albumo gallery: ${currentLink}${link?.password ? `\nGallery password: ${link.password}` : ""}`);
      if (!scope.current?.signal.aborted)
        setCopyMessage(
          "Client message copied with the private link and password when set.",
        );
    } catch {
      if (scope.current?.signal.aborted) return;
      linkInput.current?.focus();
      linkInput.current?.select();
      setCopyMessage(
        "Automatic copy is unavailable. The exact link is selected; copy it manually, or long-press on mobile.",
      );
    }
  }
  return (
    <div className="business-content">
      <Link
        className="gallery-back"
        href={businessHref("/business/galleries", business.businessId)}
      >
        Back to galleries
      </Link>
      <header className="business-page-heading">
        <p className="business-eyebrow">
          Client gallery ·{" "}
          <span className="gallery-status">{gallery.status.toLowerCase()}</span>
        </p>
        <h1>{gallery.title}</h1>
        <p>
          {gallery.clientName} · {gallery.readyPhotoCount} of{" "}
          {gallery.photoCount} photos ready
        </p>
        <p>
          {draft
            ? "Draft is private. Edit details and photos before publishing."
            : live
              ? "This gallery is live. Its title, client name and photos are frozen. Client selections are refreshed automatically."
              : "This gallery is closed permanently. Client access is disabled and the gallery cannot be reopened or edited."}
        </p>
      </header>
      <MutationFeedback mutation={mutation} />
      {mutation.conflict && (
        <section
          className="gallery-review"
          aria-labelledby="gallery-conflict-heading"
        >
          <h2 id="gallery-conflict-heading">Review the latest saved version</h2>
          <p>
            Your entered details remain intact. Review the current status before
            explicitly choosing another action.
          </p>
          <Button
            color="secondary"
            className="business-button business-secondary"
            isLoading={reviewing}
            onPress={review}
          >
            Review latest gallery
          </Button>
          <p role="alert">{reviewError}</p>
          {latest && (
            <>
              <dl className="business-details">
                <div>
                  <dt>Saved title</dt>
                  <dd>{latest.gallery.title}</dd>
                </div>
                <div>
                  <dt>Saved client</dt>
                  <dd>{latest.gallery.clientName}</dd>
                </div>
                <div>
                  <dt>Status / version</dt>
                  <dd>
                    {latest.gallery.status} / {latest.gallery.version}
                  </dd>
                </div>
                <div>
                  <dt>Ready photos</dt>
                  <dd>
                    {latest.gallery.readyPhotoCount} of{" "}
                    {latest.gallery.photoCount}
                  </dd>
                </div>
              </dl>
              <Button
                className="business-button business-secondary"
                color="secondary"
                onPress={() => {
                  if (latest.gallery.version < gallery.version) {
                    setReviewError(
                      "The gallery changed again after review. Review the latest version once more.",
                    );
                    return;
                  }
                  commit(latest);
                  metadataBaseline.current = latest.gallery;
                  mutation.resolveConflict();
                  setLatest(null);
                }}
              >
                Use reviewed version; keep my entries
              </Button>
            </>
          )}
        </section>
      )}
      <section
        className="gallery-section"
        aria-labelledby="gallery-details-heading"
      >
        <h2 id="gallery-details-heading">Gallery details</h2>
        <form
          aria-busy={mutation.busy}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <fieldset disabled={!draft || blocked}>
            <div className="gallery-fields">
              <label className="business-field">
                Gallery title
                <input
                  name="title"
                  value={title}
                  maxLength={200}
                  required
                  aria-describedby="gallery-detail-error"
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label className="business-field">
                Client name
                <input
                  name="clientName"
                  value={clientName}
                  maxLength={200}
                  required
                  aria-describedby="gallery-detail-error"
                  onChange={(event) => setClientName(event.target.value)}
                />
              </label>
            </div>
          </fieldset>
          <p id="gallery-detail-error" role="alert">
            {formError}
          </p>
          {draft && (
            <Button
              type="submit"
              className="business-button"
              isDisabled={blocked || !dirty}
              isLoading={mutation.busy}
            >
              Save gallery details
            </Button>
          )}
        </form>
      </section>
      {draft && (
        <GalleryUploads
          api={api}
          galleryId={gallery.id}
          photos={detail.photos}
          photoCount={gallery.photoCount}
          disabled={mutation.blocked}
          isBlocked={mutation.isBlocked}
          onChange={refresh}
          onPending={onPending}
          onRunning={onRunning}
          onConflict={mutation.flagConflict}
        />
      )}
      <section
        className="gallery-section"
        aria-labelledby="gallery-photos-heading"
      >
        <div className="business-section-heading">
          <h2 id="gallery-photos-heading">Photos</h2>
          <Button
            color="secondary"
            className="business-button business-secondary"
            onPress={refresh}
          >
            Refresh photos & selections
          </Button>
        </div>
        {detail.selections.length > 0 && (
          <div className="gallery-photo-filters">
            <label className="business-field">
              Client selection
              <select
                value={selectionShare}
                onChange={(event) => setSelectionShare(event.target.value)}
              >
                <option value="">All confirmed selections</option>
                {detail.selections.map((selection, index) => (
                  <option key={selection.shareId} value={selection.shareId}>
                    Selection {index + 1} ·{" "}
                    {selection.status === "SUBMITTED"
                      ? "Submitted final"
                      : "Saved draft"}{" "}
                    · {selection.photoIds.length} photos
                  </option>
                ))}
              </select>
            </label>
            <label className="gallery-check">
              <input
                type="checkbox"
                checked={selectedOnly}
                onChange={(event) => setSelectedOnly(event.target.checked)}
              />
              Show selected photos only ({ids.size})
            </label>
          </div>
        )}
        <p role="status">
          {visiblePhotos.length} photos shown
          {selectedOnly ? ` · ${ids.size} confirmed selected photo IDs` : ""}
        </p>
        {!visiblePhotos.length ? (
          <p className="gallery-empty">
            {selectedOnly
              ? "No photos in this selection."
              : "No photos yet. Add photos while this gallery is in draft."}
          </p>
        ) : (
          <ul className="gallery-photo-grid">
            {visiblePhotos.map((photo) => {
              const preview =
                photo.status === "READY"
                  ? controlledImageUrl(photo.thumbnailUrl || photo.previewUrl)
                  : null;
              return (
                <li key={photo.id} className={`!overflow-hidden !rounded-xl transition-opacity duration-200 motion-reduce:transition-none ${ids.has(photo.id) ? "!border-accent-600 ring-2 ring-accent-600" : hasSubmittedSelection ? "opacity-55" : ""}`}>
                  <div className="gallery-photo-preview relative !aspect-square">
                    {preview ? (
                      <Image
                        src={preview}
                        alt={photo.filename}
                        width={photo.width || 800}
                        height={photo.height || 600}
                        unoptimized
                        referrerPolicy="no-referrer"
                        className="!object-cover"
                      />
                    ) : (
                      <span>
                        {photo.status === "READY"
                          ? "Preview unavailable"
                          : photo.status.toLowerCase()}
                      </span>
                    )}
                    {ids.has(photo.id) && <span className="absolute right-2 top-2 rounded-full bg-accent-600 px-2 py-1 text-caption-1-semibold text-foreground-full">Selected</span>}
                  </div>
                  <div className="gallery-photo-caption">
                    <strong>{photo.filename}</strong>
                    <p>
                      {photo.status.toLowerCase()}
                      {ids.has(photo.id) ? " · Selected" : ""}
                    </p>
                    {photo.errorCode && (
                      <p>Processing issue: {photo.errorCode}</p>
                    )}
                    {draft && (
                      <Button
                        color="secondary"
                        className="business-button business-secondary"
                        isDisabled={blocked}
                        aria-label={`Remove photo ${photo.filename}`}
                        onPress={() => {
                          if (uploadGuard.current) return;
                          const body = Object.freeze({
                            baseVersion: gallery.version,
                            requestId: crypto.randomUUID(),
                          });
                          mutation.request({
                            label: "Photo removal",
                            execute: (signal) =>
                              api.removePhoto(
                                gallery.id,
                                photo.id,
                                body,
                                signal,
                              ),
                            accept: commit,
                          });
                        }}
                      >
                        Remove photo
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section
        className="gallery-section"
        aria-labelledby="gallery-lifecycle-heading"
      >
        <h2 id="gallery-lifecycle-heading">Publication</h2>
        {draft ? (
          <>
            <p>
              Publishing freezes gallery details and photos. Add at least one
              photo and wait until every eligible photo is Ready. Remove failed
              photos before publishing.
            </p>
            {dirty && (
              <p>Save your entered gallery details before publishing.</p>
            )}
            {queuePending && (
              <p>Finish or resolve the local upload queue before publishing.</p>
            )}
            <Button
              className="business-button"
              isDisabled={
                blocked || queuePending || dirty || !canPublish(detail)
              }
              onPress={() => status("LIVE")}
            >
              Publish gallery
            </Button>
          </>
        ) : live ? (
          <>
            <label className="gallery-check">
              <input
                type="checkbox"
                checked={closeConfirmed}
                disabled={blocked}
                onChange={(event) => setCloseConfirmed(event.target.checked)}
              />
              I understand closing is permanent and disables client access.
            </label>
            <Button
              className="business-button business-secondary"
              color="secondary"
              isDisabled={blocked || !closeConfirmed}
              onPress={() => status("CLOSED")}
            >
              Close gallery permanently
            </Button>
          </>
        ) : (
          <p>Closed is terminal. This gallery stays read-only.</p>
        )}
      </section>
      <section
        className="gallery-section"
        aria-labelledby="gallery-share-heading"
      >
        <h2 id="gallery-share-heading">Private client link</h2>
        {!live ? (
          <p>
            {draft
              ? "Publish the ready gallery before generating a private client link."
              : "This gallery is closed. Existing links no longer grant client access."}
          </p>
        ) : (
          <>
            {detail.share && (
              <dl className="business-details">
                <div>
                  <dt>Link status</dt>
                  <dd>
                    {detail.share.revokedAt
                      ? "Revoked"
                      : activeShare
                        ? "Active"
                        : "Expired"}
                  </dd>
                </div>
                <div><dt>Access</dt><dd>{detail.share.passwordProtected ? "Link and password" : "Private link"}</dd></div>
                <div>
                  <dt>Expires</dt>
                  <dd>
                    <time dateTime={detail.share.expiresAt}>
                      {galleryDate(detail.share.expiresAt)}
                    </time>
                  </dd>
                </div>
              </dl>
            )}
            {currentLink ? (
              <div className="gallery-link-box">
                <label className="business-field">
                  Exact private client link
                  <input
                    ref={linkInput}
                    type="text"
                    readOnly
                    value={currentLink}
                    autoComplete="off"
                    spellCheck={false}
                    onFocus={(event) => event.target.select()}
                  />
                </label>
                {link?.password && <label className="business-field">Gallery password<input type="text" readOnly value={link.password} autoComplete="off" onFocus={(event) => event.target.select()} /></label>}
                <Button
                  className="business-button business-secondary"
                  color="secondary"
                  onPress={() => void copy()}
                >
                  Copy client message
                </Button>
                <p role="status">{copyMessage}</p>
                <p>
                  This link is available only in this tab. Share it privately
                  now; its token is never stored in your browser or recovered
                  after reload.
                </p>
              </div>
            ) : (
              detail.share && (
                <p>
                  The secret token cannot be recovered after reload or from
                  saved metadata. Generate a replacement link to share access
                  again.
                </p>
              )
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                share();
              }}
            >
              <fieldset disabled={blocked}>
                <label className="business-field">
                  Link expiry (days)
                  <input
                    name="expiresInDays"
                    type="number"
                    min={1}
                    max={30}
                    step={1}
                    required
                    value={expiry}
                    onChange={(event) => setExpiry(event.target.value)}
                  />
                </label>
                <label className="gallery-check"><input type="checkbox" checked={protectLink} onChange={(event) => setProtectLink(event.target.checked)} /> Add a gallery password</label>
                {protectLink && <label className="business-field">Gallery password<input type="password" minLength={8} maxLength={128} required autoComplete="new-password" value={sharePassword} onChange={(event) => setSharePassword(event.target.value)} /><span className="text-caption-1-regular text-text-secondary">Share this password privately with your client. It cannot be recovered after you leave this page.</span></label>}
                {detail.share && (
                  <label className="gallery-check">
                    <input
                      type="checkbox"
                      checked={replaceConfirmed}
                      onChange={(event) =>
                        setReplaceConfirmed(event.target.checked)
                      }
                    />
                    Replace the previous link. It will stop working; saved
                    selections remain in this gallery.
                  </label>
                )}
              </fieldset>
              <Button
                type="submit"
                className="business-button"
                isDisabled={blocked || (!!detail.share && !replaceConfirmed)}
              >
                {detail.share
                  ? "Generate replacement link"
                  : "Generate private client link"}
              </Button>
            </form>
            {activeShare && (
              <Button
                className="business-button business-secondary"
                color="secondary"
                isDisabled={blocked}
                onPress={() => {
                  if (uploadGuard.current) return;
                  const body = Object.freeze({
                    baseVersion: gallery.version,
                    requestId: crypto.randomUUID(),
                  });
                  mutation.request({
                    label: "Client link revocation",
                    execute: (signal) => api.revoke(gallery.id, body, signal),
                    accept: (next) => {
                      commit(next);
                      setLink(null);
                      setCopyMessage("");
                    },
                  });
                }}
              >
                Revoke current link
              </Button>
            )}
          </>
        )}
      </section>
      <section
        className="gallery-section"
        aria-labelledby="gallery-selections-heading"
      >
        <h2 id="gallery-selections-heading">Client selections</h2>
        <p>
          Only selections confirmed by the server appear here. A saved draft is
          not a final submission.
        </p>
        {!detail.selections.length ? (
          <p className="gallery-empty">
            No client selections have been saved yet.
          </p>
        ) : (
          <ol className="gallery-selections">
            {detail.selections.map((selection, index) => (
              <li key={selection.shareId}>
                <h3>
                  Selection {index + 1} ·{" "}
                  {selection.status === "SUBMITTED"
                    ? "Submitted final"
                    : "Saved draft — not submitted"}
                </h3>
                <p>
                  {selection.photoIds.length} selected photos · version{" "}
                  {selection.version}
                </p>
                <p>
                  {selection.status === "SUBMITTED"
                    ? `Submitted ${galleryDate(selection.submittedAt)}`
                    : "The client can still change this draft."}
                </p>
                {selection.status === "SUBMITTED" && (
                  <Link
                    className="business-link-button"
                    href={`${businessHref(`/business/galleries/${gallery.id}/album`, business.businessId)}&shareId=${encodeURIComponent(selection.shareId)}`}
                  >
                    Create or open album →
                  </Link>
                )}
                <details>
                  <summary>Selection reference</summary>
                  <p>Share ID: {selection.shareId}</p>
                  <p>
                    Confirmed photo IDs:{" "}
                    {selection.photoIds.join(", ") || "None"}
                  </p>
                </details>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
