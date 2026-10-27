"use client";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { ApiError, errorMessage } from "@/lib/api-client";
import { UploadPhotos, guestRequest } from "./UploadPhotos";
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
    { id: string; filename: string; status: string }[]
  >([]);
  const locked = useRef(false);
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
  useEffect(() => {
    if (!guest) return;
    const controller = new AbortController();
    let polling = false;
    async function refresh() {
      if (document.hidden || polling) return;
      polling = true;
      try {
        const rows = await guestRequest<typeof uploads>(
          "/uploads",
          guest!.token,
          undefined,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setUploads(rows);
          setError("");
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(errorMessage(error));
          if (error instanceof ApiError && error.status === 403) {
            try {
              sessionStorage.removeItem(`albumo-guest:${id}`);
            } catch {
              /* Storage unavailable. */
            }
            setGuest(null);
          }
        }
      } finally {
        polling = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 4000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [guest, id]);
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
  return (
    <div className="guest-content">
      <p className="guest-brand">albumo</p>
      <header className="project-heading">
        <h1>{guest ? guest.title : "Share your photos"}</h1>
        <p>
          Add your photos to a friend’s album. No account needed. Only the album
          owner can see everyone’s photos and design the book.
        </p>
      </header>
      {error && (
        <p role="alert" className="project-feedback">
          {error}
        </p>
      )}
      {!guest ? (
        <form
          className="project-form"
          onSubmit={(event) => {
            event.preventDefault();
            void enter();
          }}
        >
          <Input
            label="Your name (optional)"
            value={name}
            onChange={setName}
            maxLength={80}
            placeholder="Your name"
          />
          <p>
            By contributing, you allow the album owner to use these photos in
            their album. Upload only photos you have permission to share.
          </p>
          <Button type="submit" isLoading={busy} isDisabled={!ready}>
            Add my moments
          </Button>
        </form>
      ) : (
        <>
          <UploadPhotos guestToken={guest.token} />
          <section className="guest-status">
            <h2>Your contributions</h2>
            <p>
              Photos appear in the owner’s library automatically once they are
              processed.
            </p>
            {uploads.map((upload) => (
              <div key={upload.id}>
                <span>{upload.filename}</span>
                <strong>
                  {upload.status === "READY"
                    ? "Added to their album"
                    : upload.status === "FAILED"
                      ? "Could not process — upload a JPEG export"
                      : "Checking photo…"}
                </strong>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
