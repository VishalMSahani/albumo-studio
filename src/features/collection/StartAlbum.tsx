"use client";
import { useEffect, useRef, useState } from "react";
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
      });
    return () => controller.abort();
  }, [selection, retry]);
  async function create() {
    if (lock.current || !configuration || !title.trim()) return;
    lock.current = true;
    setAttempted(true);
    setBusy(true);
    setError("");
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
    <div className="collection-intro">
      <AlbumSteps current="Photos" />
      <div className="project-heading">
        <h1>Name your album</h1>
      </div>
      <div className="collection-columns">
        <form
          className="project-form"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <Input
            label="Name your album"
            value={title}
            onChange={setTitle}
            maxLength={120}
            isRequired
            isDisabled={busy || attempted}
            placeholder="The summer we’ll remember"
          />
          <label className="project-field">
            Occasion
            <select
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
          </label>
          <p>
            To start designing, add at least{" "}
            {configuration?.minimumPhotos || "enough"} photos.
          </p>
          {error && <p role="alert">{error}</p>}
          {!configuration ? (
            <Button
              color="secondary"
              onPress={() => setRetry((value) => value + 1)}
            >
              Check album options
            </Button>
          ) : (
            <Button type="submit" isLoading={busy}>
              {attempted
                ? "Retry opening my album"
                : "Create album & add photos"}
            </Button>
          )}
          <a href={storefrontUrl("/products")} className="text-link">
            Choose a different album ↗
          </a>
        </form>
        {configuration && <ConfigurationSummary value={configuration} />}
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
