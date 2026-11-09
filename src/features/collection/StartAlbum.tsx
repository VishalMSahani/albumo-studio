"use client";
import { useEffect, useRef, useState } from "react";
import {
  RiArrowRightLine,
  RiBookOpenLine,
  RiCheckLine,
  RiImageLine,
  RiLockLine,
} from "@remixicon/react";
import { AlbumSteps } from "@/components/AlbumSteps";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/api-client";
import { SessionGate } from "@/features/session/SessionProvider";
import { projects, occasions, type Occasion } from "@/features/projects/api";
import { Input } from "@/components/base/input/input";
import { Button } from "@/components/base/buttons/button";
import { storefrontUrl } from "@/lib/config";
import { ConfigurationSummary } from "./ConfigurationSummary";
import type { Configuration, Selection } from "./types";

function Start({ selection }: { selection: Selection }) {
  const router = useRouter();
  const [configuration, setConfiguration] = useState<Configuration | null>(
    null,
  );
  const [occasion, setOccasion] = useState<Occasion>("EVERYDAY");
  const [title, setTitle] = useState(selection.personalText.slice(0, 120));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [retry, setRetry] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const attempt = useRef<Parameters<typeof projects.create>[0] | null>(null);
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    api
      .post<Configuration>("/api/studio/projects/configuration", selection, {
        signal: controller.signal,
      })
      .then((value) => {
        if (!controller.signal.aborted) {
          setConfiguration(value);
          setError("");
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [selection, retry]);
  async function create() {
    if (lock.current || !configuration || !title.trim()) return;
    lock.current = true;
    setAttempted(true);
    setBusy(true);
    setError("");
    // An uncertain response must retry the exact original operation, not create another album.
    attempt.current ??= {
      title: title.trim(),
      occasion,
      requestId: crypto.randomUUID(),
      selection,
    };
    try {
      const row = await projects.create(attempt.current);
      router.push(`/projects/${row.id}/photos?auto=1`);
    } catch (error) {
      setError(errorMessage(error));
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="studio-onboarding studio-details">
      <AlbumSteps current="Details" />
      <header className="studio-page-heading">
        <span className="studio-eyebrow">
          A little context. A lasting memory.
        </span>
        <h1>First, make it yours.</h1>
        <p>Give your album a name. Your photos come next.</p>
      </header>
      <div className="studio-details-layout">
        <form
          className="studio-details-form"
          aria-label="Album details"
          aria-busy={busy || checking}
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <div className="studio-panel-heading">
            <span className="studio-icon-tile">
              <RiBookOpenLine aria-hidden="true" />
            </span>
            <div>
              <h2>The story behind your album</h2>
              <p>Just the basics. You can edit these later.</p>
            </div>
          </div>
          <Input
            label="Album name"
            name="title"
            value={title}
            onChange={setTitle}
            maxLength={120}
            isRequired
            isDisabled={busy || attempted}
            placeholder="The summer we’ll remember"
            hint="This helps you find your album in Studio. It doesn’t change your chosen cover text."
          />
          <div className="project-field studio-occasion">
            <label htmlFor="album-occasion">Occasion</label>
            <select
              id="album-occasion"
              name="occasion"
              aria-describedby="album-occasion-hint"
              value={occasion}
              disabled={busy || attempted}
              onChange={(event) => setOccasion(event.target.value as Occasion)}
            >
              {Object.entries(occasions).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <span id="album-occasion-hint">
              Choose the closest fit. There’s no wrong answer.
            </span>
          </div>
          {error && (
            <div className="studio-notice is-error" role="alert">
              <p>{error}</p>
              {attempted && (
                <p>
                  Your details are kept unchanged. Retry below to recover the
                  same album, without creating a duplicate.
                </p>
              )}
            </div>
          )}
          <div className="studio-form-actions">
            {!configuration && !checking ? (
              <Button
                color="secondary"
                onPress={() => {
                  setChecking(true);
                  setError("");
                  setRetry((value) => value + 1);
                }}
              >
                Check album options
              </Button>
            ) : (
              <Button
                type="submit"
                isLoading={busy || checking}
                isDisabled={!configuration || checking}
              >
                {checking ? (
                  "Checking your album…"
                ) : busy ? (
                  "Opening your album…"
                ) : attempted ? (
                  "Retry opening my album"
                ) : (
                  <>
                    Continue to photos{" "}
                    <RiArrowRightLine aria-hidden="true" className="size-5" />
                  </>
                )}
              </Button>
            )}
            <p>
              <RiLockLine aria-hidden="true" />
              Your album and photos are private to your account.
            </p>
          </div>
        </form>
        <aside className="studio-album-summary" aria-label="Your chosen album">
          <span className="studio-eyebrow">Your starting point</span>
          <div className="studio-summary-book" aria-hidden="true">
            <RiBookOpenLine />
            <span>ALBUMO</span>
          </div>
          <h2>{configuration?.productName || "Your chosen album"}</h2>
          {configuration ? (
            <>
              <p>
                {configuration.pageCount} pages · {configuration.quantity}{" "}
                {configuration.quantity === 1 ? "copy" : "copies"}
              </p>
              <ConfigurationSummary value={configuration} />
            </>
          ) : (
            <p role="status">
              {checking
                ? "Confirming your selected format and options…"
                : "Album options couldn’t be loaded yet."}
            </p>
          )}
          <div className="studio-next-up">
            <RiImageLine aria-hidden="true" />
            <div>
              <h3>Next: your favourite photos</h3>
              <p>
                {configuration
                  ? `Add at least ${configuration.minimumPhotos} photos. We recommend ${configuration.recommendedPhotos} for a little more choice.`
                  : "Choose photos from your device, or invite friends to contribute."}
              </p>
            </div>
          </div>
          <p className="studio-summary-note">
            <RiCheckLine aria-hidden="true" />
            Your storefront choices stay with this album.
          </p>
          <a href={storefrontUrl("/products")} className="text-link">
            Choose a different album ↗
          </a>
        </aside>
      </div>
    </div>
  );
}
export function StartAlbum({ selection }: { selection: Selection }) {
  return (
    <SessionGate>
      <Start selection={selection} />
    </SessionGate>
  );
}
