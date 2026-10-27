"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/api-client";
import { Button } from "@/components/base/buttons/button";
import { SessionGate } from "@/features/session/SessionProvider";
import {
  occasions,
  projects,
  type StudioProject,
} from "@/features/projects/api";
import { designAction } from "@/features/projects/album-state";
import type { Configuration, Selection } from "./types";
import { ConfigurationSummary } from "./ConfigurationSummary";
type Format = {
  id: string;
  name: string;
  groups: {
    id: string;
    label: string;
    required: boolean;
    defaultOptionId: string;
    options: { id: string; label: string }[];
  }[];
};
function Configure({ id }: { id: string }) {
  const router = useRouter();
  const [project, setProject] = useState<StudioProject | null>(null);
  const [formats, setFormats] = useState<Format[]>([]);
  const [selection, setSelection] = useState<Selection>({
    productId: "",
    choices: {},
    quantity: 1,
    personalText: "",
  });
  const [summary, setSummary] = useState<Configuration | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    Promise.all([
      projects.get(id, c.signal),
      api.get<Format[]>("/api/studio/projects/formats", { signal: c.signal }),
    ])
      .then(([row, options]) => {
        if (c.signal.aborted) return;
        setProject(row);
        setFormats(options);
        setError("");
        if (row.configuration) router.replace(designAction(row).href);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [id, reload, router]);
  useEffect(() => {
    if (!selection.productId) return;
    const c = new AbortController();
    api
      .post<Configuration>("/api/studio/projects/configuration", selection, {
        signal: c.signal,
      })
      .then((v) => {
        if (!c.signal.aborted) {
          setSummary(v);
          setError("");
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [selection]);
  const format = formats.find((f) => f.id === selection.productId);
  function chooseFormat(productId: string) {
    const format = formats.find((f) => f.id === productId);
    setSummary(null);
    setSelection({
      productId,
      quantity: 1,
      personalText: "",
      choices: Object.fromEntries(
        (format?.groups || [])
          .filter((g) => g.required || g.defaultOptionId)
          .map((g) => [g.id, g.defaultOptionId || g.options[0].id]),
      ),
    });
  }
  async function save() {
    if (!project || !summary || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const row = await projects.configure(project, selection);
      router.replace(designAction(row).href);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Link href={`/projects/${id}`} className="text-link">
        Back to album
      </Link>
      <header className="project-heading">
        <h1>Choose your album</h1>
        <p>
          {project?.title}
          {project
            ? ` / ${occasions[project.occasion]}`
            : "Loading your draft..."}
        </p>
      </header>
      <div className="collection-columns">
        <form
          className="project-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <p>Your name and occasion stay with this draft.</p>
          <label className="project-field">
            Album
            <select
              required
              value={selection.productId}
              disabled={busy || !project || !!project.archivedAt}
              onChange={(e) => chooseFormat(e.target.value)}
            >
              <option value="">Choose an album</option>
              {formats.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          {format?.groups.map((g) => (
            <label className="project-field" key={g.id}>
              {g.label}
              <select
                required={g.required}
                value={selection.choices[g.id] || ""}
                disabled={busy}
                onChange={(e) => {
                  setSummary(null);
                  const choices = { ...selection.choices };
                  if (e.target.value) choices[g.id] = e.target.value;
                  else delete choices[g.id];
                  setSelection({ ...selection, choices });
                }}
              >
                <option value="">
                  {g.required ? "Choose an option" : "None"}
                </option>
                {g.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {error && <p role="alert">{error}</p>}
          {project?.archivedAt && (
            <p>Restore this album from its details first.</p>
          )}
          {!formats.length && project && (
            <p>No album formats are available right now.</p>
          )}
          <Button
            type="submit"
            isLoading={busy}
            isDisabled={!summary || !!project?.archivedAt}
          >
            Save format & add photos
          </Button>
          {error && (
            <Button
              color="tertiary"
              isDisabled={busy}
              onPress={() => setReload((n) => n + 1)}
            >
              Reload album
            </Button>
          )}
        </form>
        {summary && <ConfigurationSummary value={summary} />}
      </div>
    </>
  );
}
export function ConfigureAlbum({ id }: { id: string }) {
  return (
    <SessionGate>
      <Configure id={id} />
    </SessionGate>
  );
}
