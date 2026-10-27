/* eslint-disable @next/next/no-img-element -- Private signed previews must bypass the public image optimizer. */
"use client";
import { AlbumSteps } from "@/components/AlbumSteps";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { api, errorMessage } from "@/lib/api-client";
import { SessionGate } from "@/features/session/SessionProvider";
import { projects, type StudioProject } from "@/features/projects/api";
import { ConfigurationSummary } from "./ConfigurationSummary";
import { UploadPhotos } from "./UploadPhotos";
import type { Collection } from "./types";
function Photos({ id, automatic }: { id: string; automatic: boolean }) {
  const router = useRouter();
  const [project, setProject] = useState<StudioProject | null>(null);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [error, setError] = useState("");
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
        setError("");
      }
    } catch (error) {
      if (mounted.current) setError(errorMessage(error));
    } finally {
      polling.current = false;
    }
  }, [base, cursor]);
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    projects
      .get(id, controller.signal)
      .then(setProject)
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [id]);
  useEffect(() => {
    queueMicrotask(() => void refresh());
    const interval = setInterval(refresh, 4000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);
  const advance = !!collection?.canDesign && !uploading && !stay && !error;
  useEffect(() => {
    if (!advance) return;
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
  return (
    <>
      <AlbumSteps current="Photos" />
      <Link href={`/projects/${id}`} className="text-link">
        ← Album details
      </Link>
      <header className="project-heading">
        <h1>{project?.title || "Your photos"}</h1>
      </header>
      {error && (
        <p className="project-feedback" role="alert">
          {error}
        </p>
      )}
      {project?.archivedAt && (
        <p className="project-feedback">
          This album is archived. Restore it from Album details to continue.
        </p>
      )}
      {collection && (
        <div className="collection-progress">
          <div>
            <strong>{collection.ready}</strong>
            <span> / {collection.minimumPhotos} photos ready</span>
            <p>
              {collection.recommendedPhotos} recommended.
              {collection.processing > 0
                ? ` ${collection.processing} uploading or processing.`
                : ""}
            </p>
          </div>
          <progress
            value={collection.ready}
            max={collection.minimumPhotos}
            aria-label="Ready photos"
          />
          {collection.canDesign && (
            <Link href={`/projects/${id}/edit`} className="text-link">
              Continue to design →
            </Link>
          )}
        </div>
      )}
      {advance && (
        <div className="collection-ready" role="status">
          <p>Your photos are ready. Opening your design in {countdown}…</p>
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
      <div className="collection-columns">
        <UploadPhotos
          projectId={id}
          onBusy={setUploading}
          onComplete={refresh}
          disabled={!!project?.archivedAt || !project?.configuration}
        />
        <section className="invite-panel" aria-label="Invite friends">
          <h2>Collect with friends</h2>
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
              <p className="text-sm">
                Link expires {new Date(invite.expiresAt).toLocaleDateString()}.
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
              <label className="project-field">
                Private invitation link
                <input
                  value={invite.url}
                  readOnly
                  onFocus={(event) => event.target.select()}
                />
              </label>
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
          <p role="status" className="text-sm text-muted">
            {notice ||
              "Anyone with the link can contribute. Share it only with people you invite."}
          </p>
        </section>
      </div>
      <section className="photo-library">
        <div className="collection-section-title">
          <h2>Your photos</h2>
          <span className="text-sm text-muted">Synced automatically</span>
        </div>
        {collection && collection.items.length === 0 && (
          <p className="empty-photos">Uploaded photos will appear here.</p>
        )}
        <div className="collection-photo-grid">
          {collection?.items.map((photo) => (
            <article key={photo.id} className="collection-photo">
              <div className="photo-window">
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
                      : "Preparing your photo…"}
                  </span>
                )}
              </div>
              <div>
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
                        select(photo.id, event.target.checked)
                      }
                    />{" "}
                    Include in album
                    {photo.exclusionBlocked && (
                      <small>{photo.exclusionBlocked}</small>
                    )}
                  </label>
                ) : (
                  <small>
                    {photo.status === "FAILED"
                      ? "Could not process · try a JPEG export"
                      : photo.status.toLowerCase()}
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
    </>
  );
}
export function PhotoCollection(props: { id: string; automatic: boolean }) {
  return (
    <SessionGate>
      <Photos key={props.id} {...props} />
    </SessionGate>
  );
}
