/* eslint-disable @next/next/no-img-element -- Private signed previews must bypass the public image optimizer. */
"use client";
import { AlbumSteps } from "@/components/AlbumSteps";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiCheckLine,
  RiImageLine,
  RiLoader4Line,
  RiLockLine,
  RiQrCodeLine,
} from "@remixicon/react";
import { Input } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { ProgressBar } from "@/components/base/progress/progress";
import { api, errorMessage } from "@/lib/api-client";
import { SessionGate } from "@/features/session/SessionProvider";
import { projects, type StudioProject } from "@/features/projects/api";
import { ConfigurationSummary } from "./ConfigurationSummary";
import { UploadPhotos } from "./UploadPhotos";
import type { Collection } from "./types";

function Photos({ id, automatic }: { id: string; automatic: boolean }) {
  const router = useRouter();
  const [openingDesign, startDesignTransition] = useTransition();
  const [project, setProject] = useState<StudioProject | null>(null);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [error, setError] = useState("");
  const [projectError, setProjectError] = useState("");
  const [libraryError, setLibraryError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [invite, setInvite] = useState<{
    url: string;
    qr: string;
    expiresAt: string;
  } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState("");
  const [stay, setStay] = useState(!automatic);
  const [countdown, setCountdown] = useState(5);
  const [cursor, setCursor] = useState<string | undefined>();
  const [retry, setRetry] = useState(0);
  const mounted = useRef(false);
  const polling = useRef(false);
  const base = `/api/studio/projects/${id}`;
  const refresh = useCallback(async () => {
    if (polling.current || document.hidden) return;
    polling.current = true;
    try {
      const data = await api.get<Collection>(
        `${base}/photos${cursor ? `?after=${cursor}` : ""}`,
      );
      if (mounted.current) {
        setCollection(data);
        setLibraryError("");
      }
    } catch (error) {
      if (mounted.current) setLibraryError(errorMessage(error));
    } finally {
      polling.current = false;
    }
  }, [base, cursor]);
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    projects
      .get(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setProject(value);
          setProjectError("");
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setProjectError(errorMessage(error));
      });
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [id, retry]);
  useEffect(() => {
    queueMicrotask(() => void refresh());
    const interval = setInterval(refresh, 4000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);
  // Explicit navigation can use READY photos while unrelated guest assets prepare.
  // Automatic navigation waits; unresolved local batches still block both paths.
  const loadError = projectError || libraryError;
  const canContinue =
    !!collection?.canDesign &&
    !uploading &&
    !!project?.configuration &&
    !project.archivedAt &&
    !error &&
    !loadError;
  const advance = canContinue && collection?.processing === 0 && !stay;
  useEffect(() => {
    if (!advance) {
      queueMicrotask(() => setCountdown(5));
      return;
    }
    const timer = setInterval(
      () => setCountdown((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [advance]);
  useEffect(() => {
    if (advance && countdown === 0) router.replace(`/projects/${id}/edit`);
  }, [advance, countdown, id, router]);
  async function share() {
    if (sharing) return;
    setSharing(true);
    setError("");
    try {
      const data = await api.post<{
        id: string;
        token: string;
        expiresAt: string;
      }>(`${base}/invites`, {});
      const url = `${location.origin}/collect/${data.id}#${data.token}`;
      const QRCode = await import("qrcode");
      const qr = await QRCode.toDataURL(url, {
        width: 280,
        margin: 3,
        errorCorrectionLevel: "M",
        color: { dark: "#352d31", light: "#ffffff" },
      });
      setInvite({ url, qr, expiresAt: data.expiresAt });
      setNotice("A fresh invitation is ready. Previous links are now closed.");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setSharing(false);
    }
  }
  async function close() {
    setSharing(true);
    try {
      await api.post(`${base}/invites/close`, {});
      setInvite(null);
      setNotice("All invitation links are closed.");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setSharing(false);
    }
  }
  async function select(photoId: string, selected: boolean) {
    try {
      await api.patch(`${base}/photos/${photoId}`, { selected });
      await refresh();
    } catch (error) {
      setError(errorMessage(error));
    }
  }
  const remaining = collection
    ? Math.max(0, collection.minimumPhotos - collection.ready)
    : null;
  return (
    <div className="studio-onboarding studio-photo-page">
      <AlbumSteps current="Photos" />
      <Link href={`/projects/${id}`} className="studio-back-link">
        <RiArrowLeftLine aria-hidden="true" />
        Album details
      </Link>
      <header className="studio-page-heading">
        <span className="studio-eyebrow">The best part starts here</span>
        <h1>Add the moments that matter.</h1>
        <p>
          <strong>{project?.title || "Your album"}</strong> · Choose your
          photos. We’ll get them ready for your design.
        </p>
      </header>
      {(error || loadError) && (
        <div className="studio-notice is-error" role="alert">
          <p>{error || loadError}</p>
          <Button
            color="secondary"
            onPress={() => {
              setError("");
              setRetry((value) => value + 1);
              void refresh();
            }}
          >
            Retry loading
          </Button>
        </div>
      )}
      {!project && !projectError && (
        <p className="studio-processing-status" role="status">
          <RiLoader4Line
            className="animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Opening your album details…
        </p>
      )}
      {project?.archivedAt && (
        <p className="studio-notice">
          This album is archived. Restore it from Album details to continue.
        </p>
      )}
      <div className="studio-photo-layout">
        <div className="studio-upload-column">
          <UploadPhotos
            projectId={id}
            onBusy={setUploading}
            onComplete={refresh}
            disabled={!!project?.archivedAt || !project?.configuration}
          />
          <p className="studio-private-note">
            <RiLockLine aria-hidden="true" />
            Only you can view this photo library. Invitations are upload-only.
          </p>
        </div>
        <aside
          className="studio-collection-sidebar"
          aria-label="Photo readiness and invitations"
        >
          <section className="studio-readiness" aria-label="Photo readiness">
            <div className="studio-panel-heading">
              <span className="studio-icon-tile">
                <RiImageLine aria-hidden="true" />
              </span>
              <h2>Your album, taking shape</h2>
            </div>
            {collection ? (
              <>
                <div className="studio-ready-count">
                  <strong>{collection.ready}</strong>
                  <span>of {collection.minimumPhotos} photos ready</span>
                </div>
                <ProgressBar
                  value={Math.min(collection.ready, collection.minimumPhotos)}
                  maxValue={collection.minimumPhotos}
                  aria-label="Ready photos"
                  showValueLabel={false}
                />
                <p>
                  {remaining
                    ? `Add ${remaining} more ${remaining === 1 ? "photo" : "photos"} to start designing.`
                    : "You have enough photos to start designing."}{" "}
                  {collection.recommendedPhotos} recommended for more choice.
                </p>
                {collection.processing > 0 && (
                  <p className="studio-processing-status" role="status">
                    <RiLoader4Line
                      className="animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    Preparing {collection.processing}{" "}
                    {collection.processing === 1 ? "photo" : "photos"} for your
                    album…
                  </p>
                )}
                <Button
                  isLoading={openingDesign}
                  isDisabled={!canContinue}
                  onPress={() =>
                    startDesignTransition(() =>
                      router.push(`/projects/${id}/edit`),
                    )
                  }
                >
                  {openingDesign ? (
                    "Opening your designer…"
                  ) : (
                    <>
                      Continue to design{" "}
                      <RiArrowRightLine aria-hidden="true" className="size-5" />
                    </>
                  )}
                </Button>
                {!canContinue && (
                  <span className="studio-readiness-help">
                    {loadError || error
                      ? "Resolve the message above, then try again."
                      : project?.archivedAt
                        ? "Restore this album to continue."
                        : uploading
                          ? "Finish or resolve the current upload batch first."
                          : "Ready photos count toward your album minimum."}
                  </span>
                )}
                {canContinue && collection.processing > 0 && (
                  <span className="studio-readiness-help">
                    You can design with your ready photos now, or wait for the
                    rest.
                  </span>
                )}
              </>
            ) : (
              <p className="studio-processing-status" role="status">
                <RiLoader4Line
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                Checking your photo library…
              </p>
            )}
            {advance && (
              <div className="studio-auto-advance" role="status">
                <RiCheckLine aria-hidden="true" />
                <p>
                  Your photos are ready. Opening your design in {countdown}…
                </p>
                <Button
                  color="secondary"
                  onPress={() => {
                    setStay(true);
                    router.replace(`/projects/${id}/photos`, { scroll: false });
                  }}
                >
                  Keep collecting first
                </Button>
              </div>
            )}
          </section>
          <details
            className="studio-invitation"
            open={invite ? true : undefined}
          >
            <summary>
              <RiQrCodeLine aria-hidden="true" />
              <span>
                Collect with friends
                <small>Invite someone to add their moments</small>
              </span>
            </summary>
            <div className="studio-invitation-body">
              <p>
                Friends scan your QR and add photos directly to this album. They
                can’t view the library or edit your book.
              </p>
              {invite && (
                <>
                  <img
                    src={invite.qr}
                    width={280}
                    height={280}
                    alt="Scan to contribute photos to this album"
                    className="invite-qr"
                  />
                  {["localhost", "127.0.0.1"].includes(
                    new URL(invite.url).hostname,
                  ) && (
                    <p>
                      For a friend’s phone, open Studio from its shared HTTPS
                      address. A localhost QR only opens on this computer.
                    </p>
                  )}
                  <p>
                    Link expires{" "}
                    {new Date(invite.expiresAt).toLocaleDateString()}.
                  </p>
                  <Button
                    color="secondary"
                    onPress={async () => {
                      try {
                        await navigator.clipboard.writeText(invite.url);
                        setNotice("Invitation link copied.");
                      } catch {
                        setNotice("Copy the link from the field below.");
                      }
                    }}
                  >
                    Copy invitation link
                  </Button>
                  <Input
                    label="Private invitation link"
                    value={invite.url}
                    isReadOnly
                    onFocus={(event) => event.target.select()}
                  />
                </>
              )}
              <Button
                isLoading={sharing}
                isDisabled={!!project?.archivedAt || !project?.configuration}
                onPress={share}
              >
                {invite ? "Replace QR & close old link" : "Create a private QR"}
              </Button>
              <Button
                color="tertiary"
                isDisabled={sharing || !project?.configuration}
                onPress={close}
              >
                Close all invitation links
              </Button>
              <p role="status">
                {notice ||
                  "Anyone with the link can contribute. Share it only with people you invite."}
              </p>
            </div>
          </details>
        </aside>
      </div>
      <section
        className="studio-photo-library"
        aria-labelledby="photo-library-title"
      >
        <div className="studio-library-heading">
          <div>
            <h2 id="photo-library-title">Your photos</h2>
            <p>Choose which moments make it into your album.</p>
          </div>
          {collection && !libraryError && (
            <span className="studio-sync-label">
              <RiCheckLine aria-hidden="true" />
              Synced automatically
            </span>
          )}
        </div>
        {collection && collection.items.length === 0 && (
          <div className="studio-library-empty">
            <RiImageLine aria-hidden="true" />
            <h3>A home for your favourite moments.</h3>
            <p>Upload photos above. They’ll appear here as they’re prepared.</p>
          </div>
        )}
        <div className="studio-photo-grid">
          {collection?.items.map((photo) => (
            <article
              key={photo.id}
              className="studio-photo-card"
              data-photo-status={photo.status}
            >
              <div className="studio-photo-window">
                {photo.previewUrl ? (
                  <img
                    src={photo.previewUrl}
                    alt={photo.filename}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span>
                    {photo.status === "FAILED"
                      ? "Please upload this photo again"
                      : photo.status === "CANCELLED"
                        ? "Upload cancelled"
                        : "Preparing your photo…"}
                  </span>
                )}
                {["UPLOADING", "PROCESSING"].includes(photo.status) && (
                  <span className="studio-photo-processing">
                    <RiLoader4Line
                      className="animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                    Preparing
                  </span>
                )}
              </div>
              <div className="studio-photo-copy">
                <strong title={photo.filename}>{photo.filename}</strong>
                <span>From {photo.contributor}</span>
                {photo.usedInDesign && (
                  <Link
                    className="text-link"
                    href={`/projects/${id}/edit?photo=${photo.id}`}
                  >
                    Replace in design
                  </Link>
                )}
                {photo.status === "READY" ? (
                  <label>
                    <input
                      type="checkbox"
                      checked={photo.selected}
                      disabled={
                        !!project?.archivedAt || !!photo.exclusionBlocked
                      }
                      onChange={(event) =>
                        void select(photo.id, event.target.checked)
                      }
                    />
                    Include in album
                    {photo.exclusionBlocked && (
                      <small>{photo.exclusionBlocked}</small>
                    )}
                  </label>
                ) : (
                  <small>
                    {photo.status === "FAILED"
                      ? "Could not process · try a JPEG export"
                      : photo.status === "CANCELLED"
                        ? "Upload cancelled · add this photo again"
                        : "Getting ready for your album"}
                  </small>
                )}
              </div>
            </article>
          ))}
        </div>
        <div className="collection-actions">
          {cursor && (
            <Button color="secondary" onPress={() => setCursor(undefined)}>
              Newest photos
            </Button>
          )}
          {collection?.nextCursor && (
            <Button
              color="secondary"
              onPress={() => setCursor(collection.nextCursor!)}
            >
              Older photos
            </Button>
          )}
        </div>
      </section>
      {project?.configuration && (
        <ConfigurationSummary value={project.configuration} />
      )}
    </div>
  );
}
export function PhotoCollection(props: { id: string; automatic: boolean }) {
  return (
    <SessionGate>
      <Photos key={props.id} {...props} />
    </SessionGate>
  );
}
