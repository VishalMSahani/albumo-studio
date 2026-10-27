"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { ApiError, errorMessage } from "@/lib/api-client";
import { SessionGate } from "@/features/session/SessionProvider";
import { occasions, projects, type Occasion } from "./api";

function CreateForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [occasion, setOccasion] = useState<Occasion>("EVERYDAY");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const attempt = useRef<{
    title: string;
    occasion: Occasion;
    requestId: string;
  } | null>(null);
  const locked = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked.current) return;
    if (!title.trim()) {
      setError("Give your album a name first.");
      return;
    }
    locked.current = true;
    setBusy(true);
    setError("");
    // A lost response retries the same payload and key, never a second album.
    attempt.current ??= {
      title: title.trim(),
      occasion,
      requestId: crypto.randomUUID(),
    };
    try {
      const project = await projects.create(attempt.current);
      router.push(`/projects/${project.id}`);
    } catch (error) {
      setError(errorMessage(error));
      if (error instanceof ApiError && error.status === 400) {
        attempt.current = null;
        setUncertain(false);
      } else setUncertain(true);
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="project-form">
      <Input
        label="Album name"
        name="title"
        value={title}
        onChange={setTitle}
        maxLength={120}
        isRequired
        isDisabled={busy || uncertain}
        placeholder="Our little life, summer 2026"
      />
      <label className="project-field">
        Occasion
        <select
          name="occasion"
          value={occasion}
          onChange={(event) => setOccasion(event.target.value as Occasion)}
          disabled={busy || uncertain}
        >
          {Object.entries(occasions).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <div role="alert" className="project-feedback">
          <p>{error}</p>
          {uncertain && (
            <p>
              Retry to recover this draft. Check{" "}
              <Link href="/" className="text-link">
                My albums
              </Link>{" "}
              before starting a new one.
            </p>
          )}
        </div>
      )}
      <Button type="submit" isLoading={busy}>
        {uncertain ? "Retry creating album" : "Create my album"}
      </Button>
      <p className="text-sm text-muted">
        Saves a name-only draft. Choose a product on Albumo to start designing.
      </p>
    </form>
  );
}
export function NewProject() {
  return (
    <SessionGate>
      <CreateForm />
    </SessionGate>
  );
}
