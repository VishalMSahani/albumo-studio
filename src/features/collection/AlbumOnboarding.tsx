"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import albumoLogo from "../../../public/albumo-logo.png";
import { useRouter } from "next/navigation";
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiCheckLine,
  RiEdit2Line,
  RiGroupLine,
  RiSparkling2Line,
} from "@remixicon/react";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { Input } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { Counter } from "@/components/base/badges/counter";
import { StudioLoader } from "@/components/StudioLoader";
import { api, errorMessage } from "@/lib/api-client";
import { projects, type StudioProject } from "@/features/projects/api";
import { StudioFlowGate } from "./StudioFlowGate";
import { FlowStage } from "./FlowStage";
import { UploadPhotos } from "./UploadPhotos";
import { PrivatePhoto } from "./PrivatePhoto";
import { usePhotoPolling } from "./usePhotoPolling";
import { PhotoRetryButton } from "./PhotoRetryButton";
import { FriendPhotoInvite } from "./FriendPhotoInvite";
import { ConfigurationSummary } from "./ConfigurationSummary";
import type { Collection, Configuration, Selection } from "./types";

function Flow({
  selection,
  projectId: initialId,
}: {
  selection?: Selection;
  projectId?: string;
}) {
  const router = useRouter();
  const [id, setId] = useState(initialId || "");
  const [project, setProject] = useState<StudioProject | null>(null);
  const [configuration, setConfiguration] = useState<Configuration | null>(
    null,
  );
  const [collection, setCollection] = useState<Collection | null>(null);
  const [step, setStep] = useState<"name" | "photos" | "mode" | "opening">(
    initialId ? "photos" : "name",
  );
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [libraryError, setLibraryError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(true);
  const [details, setDetails] = useState(false);
  const [retry, setRetry] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const attempt = useRef<Parameters<typeof projects.create>[0] | null>(null);
  const lock = useRef(false);
  const active = useRef(true);
  const polling = useRef(false);
  const selectionKey = JSON.stringify(selection);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const load = id
      ? projects.get(id, controller.signal)
      : api.post<Configuration>(
          "/api/studio/projects/configuration",
          JSON.parse(selectionKey || "null"),
          { signal: controller.signal },
        );
    load
      .then((value) => {
        if (controller.signal.aborted) return;
        if (id) {
          const row = value as StudioProject;
          setProject(row);
          setTitle(row.title);
          setConfiguration(row.configuration || null);
          if (!row.configuration)
            throw new Error("Choose an album format to continue.");
        } else setConfiguration(value as Configuration);
        setError("");
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, selectionKey, retry]);
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!id || polling.current || document.hidden || !navigator.onLine)
        return;
      polling.current = true;
      try {
        const data = await api.get<Collection>(
          `/api/studio/projects/${id}/photos`,
          { signal },
        );
        if (active.current && !signal?.aborted) {
          setCollection(data);
          setLibraryError("");
        }
      } catch (failure) {
        if (
          active.current &&
          (!signal?.aborted || signal.reason?.name === "TimeoutError")
        )
          setLibraryError(errorMessage(failure));
      } finally {
        polling.current = false;
      }
    },
    [id],
  );
  usePhotoPolling(refresh, {
    enabled: !!id && step === "photos" && !details,
    active: uploading || !!collection?.processing,
    failed: !!libraryError,
    statusPath: id ? `/api/studio/projects/${id}/photos/status` : undefined,
  });
  async function create() {
    if (lock.current || !selection || !configuration || !title.trim()) return;
    lock.current = true;
    setAttempted(true);
    setBusy(true);
    setError("");
    attempt.current ??= {
      title: title.trim(),
      occasion: "EVERYDAY",
      requestId: crypto.randomUUID(),
      selection,
    };
    try {
      const row = await projects.create(attempt.current);
      if (!active.current) return;
      setProject(row);
      setId(row.id);
      setStep("photos");
      // A refresh or sign-in returns to this saved album, without recreating it.
      window.history.replaceState(
        null,
        "",
        "/start?" + new URLSearchParams({ album: row.id }),
      );
    } catch (failure) {
      if (active.current) setError(errorMessage(failure));
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }
  const canContinue =
    !!collection?.canDesign &&
    !uploading &&
    !!configuration &&
    !project?.archivedAt &&
    !libraryError &&
    !error;
  if (loading) return <StudioLoader />;
  const phase = details ? "details" : step;
  const heading = details
    ? "Album details"
    : step === "name"
      ? "Name your album"
      : step === "photos"
        ? "Add your photos"
        : step === "mode"
          ? "How would you like to design?"
          : "Opening your designer";
  return (
    <Modal
      isOpen
      isDismissable={false}
      isKeyboardDismissDisabled
      size="lg"
      className="gap-4 bg-background-primary-default py-6 sm:py-8 [&_[data-text]]:inline-flex [&_[data-text]]:items-center [&_[data-text]]:gap-2"
      aria-label={heading}
    >
      <div className="shrink-0 px-6 sm:px-8">
        <Image src={albumoLogo} alt="Albumo" className="h-auto w-28" preload />
      </div>
      <ModalHeader
        title={<span className="text-title-1-medium">{heading}</span>}
        showCloseButton={false}
        className="px-6 sm:px-8"
      />
      <ModalBody className="px-6 sm:px-8">
        <FlowStage step={phase}>
          {details ? (
            <div className="grid gap-4 pb-2">
              {configuration && (
                <ConfigurationSummary value={configuration} expanded />
              )}
              {id && (
                <Link
                  href={`/projects/${id}/photos?view=library`}
                  className="text-body-medium text-accent-700 underline underline-offset-4"
                >
                  More photo options
                </Link>
              )}
            </div>
          ) : step === "opening" ? (
            <StudioLoader label="Opening your designer" />
          ) : step === "name" ? (
            <form
              id="album-name"
              className="grid gap-5 py-3"
              onSubmit={(event) => {
                event.preventDefault();
                void create();
              }}
              aria-busy={busy}
            >
              <Input
                label="Album name"
                name="title"
                placeholder="Our favourite moments"
                value={title}
                onChange={setTitle}
                maxLength={120}
                isRequired
                isDisabled={busy || attempted}
                autoFocus
                inputClassName="text-body-regular"
              />
            </form>
          ) : step === "photos" ? (
            <div className="grid gap-5 pb-2">
              {project?.archivedAt ? (
                <p
                  role="alert"
                  className="text-body-regular text-text-error-primary"
                >
                  Restore this album before adding photos.
                </p>
              ) : null}
              <UploadPhotos
                compact
                projectId={id}
                onBusy={setUploading}
                onComplete={refresh}
                disabled={!configuration || !!project?.archivedAt}
              />
              <FriendPhotoInvite
                projectId={id}
                disabled={!configuration || !!project?.archivedAt}
              />
              {collection && (
                <>
                  <div
                    className="flex flex-wrap gap-2"
                    role="status"
                    aria-live="polite"
                  >
                    <Counter className="rounded-full bg-accent-50 px-3 py-1 text-accent-700">
                      {collection.ready} ready
                    </Counter>
                    {collection.processing > 0 && (
                      <Counter className="rounded-full px-3 py-1">
                        {collection.processing} preparing
                      </Counter>
                    )}
                    {collection.ready < collection.minimumPhotos && (
                      <Counter className="rounded-full px-3 py-1">
                        {collection.minimumPhotos - collection.ready} more
                        needed
                      </Counter>
                    )}
                  </div>
                  {collection.items.length > 0 && (
                    <div
                      className="grid grid-cols-3 gap-2 sm:grid-cols-4"
                      aria-label="Your photos"
                    >
                      {collection.items.map((photo, index) => (
                        <figure
                          key={photo.id}
                          className="m-0 grid min-w-0 content-start gap-2"
                        >
                          <div
                            className="relative aspect-square overflow-hidden rounded-xl bg-background-tertiary-default"
                            data-photo-status={photo.status}
                          >
                            {photo.previewUrl ? (
                              <PrivatePhoto
                                src={photo.previewUrl}
                                alt={`Album photo ${index + 1}`}
                                className="size-full object-cover"
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span className="flex size-full items-center justify-center text-caption-1-regular text-text-secondary">
                                {photo.status === "FAILED"
                                  ? "Could not prepare"
                                  : photo.status === "UPLOADING"
                                    ? "Uploading"
                                    : "Preparing"}
                              </span>
                            )}
                            {photo.status === "READY" && (
                              <span className="absolute end-1 bottom-1 rounded-full bg-background-primary-default p-1 text-accent-700">
                                <RiCheckLine className="size-3" aria-hidden />
                              </span>
                            )}
                          </div>
                          {photo.canRetry && (
                            <PhotoRetryButton
                              retry={async () => {
                                await api.post(
                                  `/api/studio/projects/${id}/photos/${photo.id}/retry`,
                                );
                                await refresh();
                              }}
                            />
                          )}
                          {(photo.isGuest ?? photo.contributor !== "You") && (
                            <figcaption className="flex min-w-0">
                              <Counter
                                data-friend-photo
                                aria-label={`Uploaded by ${photo.contributor || "a friend"}`}
                                title={`Uploaded by ${photo.contributor || "a friend"}`}
                                className="min-w-0 max-w-full gap-1 rounded-full bg-accent-50 px-2 py-1 text-caption-1-medium text-accent-700"
                              >
                                <RiGroupLine
                                  className="size-3 shrink-0"
                                  aria-hidden
                                />
                                <span className="truncate">
                                  From{" "}
                                  {photo.contributor === "You"
                                    ? "a friend"
                                    : photo.contributor || "a friend"}
                                </span>
                              </Counter>
                            </figcaption>
                          )}
                        </figure>
                      ))}
                    </div>
                  )}
                  {collection.items.some(
                    (photo) => photo.status === "FAILED" && !photo.canRetry,
                  ) && (
                    <p
                      role="alert"
                      className="text-body-regular text-text-error-primary"
                    >
                      A photo couldn&apos;t be prepared. Please add it again.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="grid gap-3 py-2 sm:grid-cols-2">
              <Button
                data-stage-focus
                color="secondary"
                className="min-h-36 rounded-3xl border-border-button-default bg-background-secondary-default text-text-primary hover:bg-background-secondary-hover"
                isDisabled={!canContinue}
                onPress={() => {
                  if (!canContinue) return;
                  setStep("opening");
                  router.push(`/projects/${id}/edit`);
                }}
              >
                <span className="flex flex-col items-center gap-3 text-body-medium">
                  <RiEdit2Line className="size-8 text-accent-600" aria-hidden />
                  Manual design
                </span>
              </Button>
              <Button
                color="secondary"
                isDisabled
                className="min-h-36 rounded-3xl border-border-button-default bg-background-secondary-default text-text-secondary disabled:opacity-100"
              >
                <span className="flex flex-col items-center gap-3 text-body-medium">
                  <RiSparkling2Line className="size-8" aria-hidden />
                  AI design
                  <Counter className="rounded-full px-3 py-1">
                    Coming Soon
                  </Counter>
                </span>
              </Button>
            </div>
          )}
          {(error || libraryError) && (
            <div className="grid gap-3 py-3" role="alert">
              <p className="text-body-regular text-text-error-primary">
                {error || libraryError}
              </p>
              {!attempted && (
                <Button
                  color="secondary"
                  onPress={() => {
                    setError("");
                    setRetry((value) => value + 1);
                    void refresh();
                  }}
                >
                  Try again
                </Button>
              )}
            </div>
          )}
        </FlowStage>
      </ModalBody>
      {step !== "opening" && (
        <ModalFooter className="flex-row items-center justify-between px-6 sm:justify-between sm:px-8">
          {details ? (
            <Button
              color="secondary"
              onPress={() => {
                if (step === "photos") setUploading(true);
                setDetails(false);
              }}
            >
              Back
            </Button>
          ) : step === "mode" ? (
            <Button
              color="secondary"
              onPress={() => {
                setUploading(true);
                setStep("photos");
              }}
            >
              <RiArrowLeftLine className="size-4" aria-hidden /> Photos
            </Button>
          ) : (
            <Button
              color="tertiary"
              isDisabled={busy || (step === "photos" && uploading)}
              onPress={() => setDetails(true)}
            >
              Album details
            </Button>
          )}
          {!details && step === "name" && (
            <Button
              type="submit"
              form="album-name"
              isLoading={busy}
              isDisabled={!configuration || !title.trim()}
            >
              {attempted && !busy ? "Try again" : "Next"}
              <RiArrowRightLine className="size-4" aria-hidden />
            </Button>
          )}
          {!details && step === "photos" && (
            <Button
              data-stage-focus
              isDisabled={!canContinue}
              onPress={() => setStep("mode")}
            >
              Next
              <RiArrowRightLine className="size-4" aria-hidden />
            </Button>
          )}
        </ModalFooter>
      )}
    </Modal>
  );
}
export function AlbumOnboarding(props: {
  selection?: Selection;
  projectId?: string;
}) {
  return (
    <StudioFlowGate>
      <Flow {...props} />
    </StudioFlowGate>
  );
}
