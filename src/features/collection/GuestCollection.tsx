"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import albumoLogo from "../../../public/albumo-logo.png";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { Counter } from "@/components/base/badges/counter";
import { StudioLoader } from "@/components/StudioLoader";
import { FlowStage } from "./FlowStage";
import { Input } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { ApiError, errorMessage } from "@/lib/api-client";
import { UploadPhotos, guestRequest } from "./UploadPhotos";
import { PrivatePhoto } from "./PrivatePhoto";
import { usePhotoPolling } from "./usePhotoPolling";
import { PhotoRetryButton } from "./PhotoRetryButton";
type Guest = {
  token: string;
  projectId: string;
  title: string;
  expiresAt: string;
};
export function GuestCollection({ id }: { id: string }) {
  const token = useRef("");
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [guest, setGuest] = useState<Guest | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState<
    {
      id: string;
      filename: string;
      status: string;
      previewUrl?: string | null;
      canRetry?: boolean;
    }[]
  >([]);
  const locked = useRef(false);
  const polling = useRef(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    token.current ||= location.hash.slice(1);
    history.replaceState(null, "", location.pathname);
    queueMicrotask(() => {
      try {
        const stored = JSON.parse(
          sessionStorage.getItem(`albumo-guest:${id}`) || "null",
        ) as Guest | null;
        if (
          stored &&
          /^[a-f0-9]{64}$/.test(stored.token) &&
          Date.parse(stored.expiresAt) > Date.now()
        )
          setGuest(stored);
        else sessionStorage.removeItem(`albumo-guest:${id}`);
      } catch {
        /* Storage may be disabled. The invitation still works. */
      }
      setReady(true);
    });
  }, [id]);
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!guest || document.hidden || !navigator.onLine || polling.current)
        return;
      polling.current = true;
      try {
        const rows = await guestRequest<typeof uploads>(
          "/uploads",
          guest.token,
          undefined,
          signal,
        );
        if (!signal?.aborted) {
          setUploads(rows);
          setError("");
        }
      } catch (failure) {
        if (!signal?.aborted || signal.reason?.name === "TimeoutError") {
          setError(errorMessage(failure));
          if (failure instanceof ApiError && failure.status === 403) {
            try {
              sessionStorage.removeItem(`albumo-guest:${id}`);
            } catch {
              /* Storage unavailable. */
            }
            setGuest(null);
          }
        }
      } finally {
        polling.current = false;
      }
    },
    [guest, id],
  );
  usePhotoPolling(refresh, {
    enabled: !!guest,
    active:
      uploading ||
      uploads.some((upload) =>
        ["UPLOADING", "PROCESSING"].includes(upload.status),
      ),
    failed: !!error,
  });
  async function enter() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      if (!/^[a-f0-9]{64}$/.test(token.current))
        throw new Error(
          "Open the complete invitation link, or scan the QR again.",
        );
      const next = await guestRequest<Guest>("/exchange", undefined, {
        inviteId: id,
        token: token.current,
        displayName: name || "Friend",
      });
      try {
        sessionStorage.setItem(`albumo-guest:${id}`, JSON.stringify(next));
      } catch {
        /* Tab-only recovery unavailable. */
      }
      setGuest(next);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const added = uploads.filter((upload) => upload.status === "READY").length;
  const preparing = uploads.filter((upload) =>
    ["UPLOADING", "PROCESSING"].includes(upload.status),
  ).length;
  const failed = uploads.filter(
    (upload) => upload.status === "FAILED" && !upload.canRetry,
  ).length;
  return (
    <Modal
      isOpen
      isDismissable={false}
      isKeyboardDismissDisabled
      size="lg"
      className="gap-5 bg-background-primary-default py-6 sm:py-8 [&_[data-text]]:inline-flex [&_[data-text]]:items-center [&_[data-text]]:gap-2"
    >
      <div className="shrink-0 px-6 sm:px-8">
        <Image src={albumoLogo} alt="Albumo" className="h-auto w-28" preload />
      </div>
      <ModalHeader
        title={
          <span className="text-title-1-medium">
            {guest ? "Add your photos" : "Share your photos"}
          </span>
        }
        description={
          guest ? (
            <span className="break-words">{guest.title}</span>
          ) : (
            "Add your moments to a friend’s album."
          )
        }
        showCloseButton={false}
        className="px-6 sm:px-8"
      >
        <div className="flex pt-3">
          <Counter className="rounded-full bg-accent-50 px-3 py-1 text-accent-700">
            {guest ? "Upload only" : "No account needed"}
          </Counter>
        </div>
      </ModalHeader>
      <ModalBody className="px-6 sm:px-8">
        <FlowStage step={!ready ? "loading" : guest ? "upload" : "name"}>
          {!ready ? (
            <StudioLoader label="Opening your invitation" />
          ) : (
            <div className="grid gap-5 py-3">
              {error && (
                <p
                  role="alert"
                  className="text-body-regular text-text-error-primary"
                >
                  {error}
                </p>
              )}
              {!guest ? (
                <form
                  id="guest-name"
                  className="grid gap-5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void enter();
                  }}
                  aria-busy={busy}
                >
                  <Input
                    label="Your name (optional)"
                    name="guest-name"
                    value={name}
                    onChange={setName}
                    maxLength={80}
                    autoComplete="given-name"
                    autoFocus
                    placeholder="Your name"
                    isDisabled={busy}
                    inputClassName="text-body-regular outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                  />
                  <p className="text-caption-1-regular text-text-secondary">
                    Only share photos you have permission to use in this album.
                  </p>
                </form>
              ) : (
                <>
                  <UploadPhotos
                    compact
                    guestToken={guest.token}
                    onBusy={setUploading}
                    onComplete={refresh}
                  />
                  <section
                    data-guest-status
                    className="grid gap-3"
                    aria-label="Your contributions"
                  >
                    <div
                      className="flex flex-wrap gap-2"
                      role="status"
                      aria-live="polite"
                    >
                      {added > 0 && (
                        <Counter className="rounded-full bg-accent-50 px-3 py-1 text-accent-700">
                          {added} added
                        </Counter>
                      )}
                      {preparing > 0 && (
                        <Counter className="rounded-full px-3 py-1">
                          {preparing} preparing
                        </Counter>
                      )}
                      {failed > 0 && (
                        <Counter className="rounded-full px-3 py-1 text-text-error-primary">
                          {failed} could not be added
                        </Counter>
                      )}
                      <span className="sr-only">
                        {added > 0 ? "Added to their album" : ""}
                      </span>
                    </div>
                    {uploads.length > 0 && (
                      <div
                        className="grid grid-cols-3 gap-2 sm:grid-cols-4"
                        aria-label="Photos you shared"
                      >
                        {uploads.map((upload, index) => (
                          <div
                            key={upload.id}
                            className="grid min-w-0 content-start gap-1"
                            data-guest-photo={upload.id}
                          >
                            {upload.previewUrl ? (
                              <PrivatePhoto
                                src={upload.previewUrl}
                                alt={`Your shared photo ${index + 1}`}
                                className="aspect-square w-full rounded-xl object-cover"
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span className="grid aspect-square place-items-center rounded-xl bg-background-tertiary-default px-1 text-center text-caption-1-regular text-text-secondary">
                                {upload.status === "FAILED"
                                  ? "Could not prepare"
                                  : upload.status === "READY"
                                    ? "Added"
                                    : upload.status === "UPLOADING"
                                      ? "Uploading"
                                      : "Preparing"}
                              </span>
                            )}
                            {guest && upload.canRetry && (
                              <PhotoRetryButton
                                retry={async () => {
                                  await guestRequest(
                                    `/uploads/${upload.id}/retry`,
                                    guest.token,
                                    {},
                                  );
                                  await refresh();
                                }}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="text-caption-1-regular text-text-secondary">
                      {added > 0
                        ? "Your photos are shared with the album owner. You can add more anytime."
                        : "Your photos are shared only with the album owner."}
                    </p>
                    {failed > 0 && (
                      <p
                        role="alert"
                        className="text-body-regular text-text-error-primary"
                      >
                        Please add any unsuccessful photos again as JPG, PNG,
                        WebP or HEIC.
                      </p>
                    )}
                  </section>
                </>
              )}
            </div>
          )}
        </FlowStage>
      </ModalBody>
      {!guest && (
        <ModalFooter className="justify-end px-6 sm:px-8">
          <Button
            type="submit"
            form="guest-name"
            className="min-h-12 w-full text-body-medium sm:w-auto sm:min-w-28"
            isLoading={busy}
            isDisabled={!ready}
          >
            Continue
          </Button>
        </ModalFooter>
      )}
    </Modal>
  );
}
