"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import type {
  BusinessAlbum,
  BusinessAlbumSelectionContext,
} from "../../../../packages/business-album-contracts/index";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import {
  BusinessLoading,
  BusinessNotice,
  useBusiness,
} from "@/features/business/BusinessProvider";
import { accessError, businessHref } from "@/features/business/api";
import { ConfigurationSummary } from "@/features/collection/ConfigurationSummary";
import type { Configuration, Selection } from "@/features/collection/types";
import { occasions, type Occasion } from "@/features/projects/api";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { albumHref, createBusinessAlbumApi } from "./api";
import { BusinessAlbumSteps } from "./BusinessAlbumSteps";
import { createAlbumWorkflow } from "./workflow";

type Format = {
  id: string;
  name: string;
  groups: {
    id: string;
    label: string;
    required: boolean;
    defaultOptionId?: string;
    options: { id: string; label: string }[];
  }[];
};
export function CreateSelectionAlbum({
  galleryId,
  shareId,
}: {
  galleryId: string;
  shareId: string;
}) {
  const { business, invalidate } = useBusiness();
  if (business.status !== "ACTIVE")
    return (
      <BusinessNotice title="Activate your business to create albums">
        <p>Complete and activate your business profile first.</p>
        <Link
          className="business-link-button"
          href={businessHref("/business/onboarding", business.businessId)}
        >
          Complete setup
        </Link>
      </BusinessNotice>
    );
  return (
    <CreateAlbumForm
      key={`${business.businessId}:${galleryId}:${shareId}`}
      galleryId={galleryId}
      shareId={shareId}
      businessId={business.businessId}
      invalidate={invalidate}
    />
  );
}
function CreateAlbumForm({
  galleryId,
  shareId,
  businessId,
  invalidate,
}: {
  galleryId: string;
  shareId: string;
  businessId: string;
  invalidate: (error: unknown) => void;
}) {
  const router = useRouter();
  const transport = useMemo(
    () => createBusinessAlbumApi(businessId),
    [businessId],
  );
  const workflow = useMemo(() => createAlbumWorkflow(transport), [transport]);
  const [context, setContext] = useState<BusinessAlbumSelectionContext | null>(
    null,
  );
  const [existing, setExisting] = useState<BusinessAlbum | null>(null);
  const [formats, setFormats] = useState<Format[]>([]);
  const [title, setTitle] = useState("");
  const [occasion, setOccasion] = useState<Occasion>("CELEBRATION");
  const [selection, setSelection] = useState<Selection>({
    productId: "",
    choices: {},
    quantity: 1,
    personalText: "",
  });
  const [formatResult, setFormatResult] = useState<{
    selection: Selection;
    value: Configuration | null;
    error: string;
  } | null>(null);
  const summary =
    formatResult?.selection === selection ? formatResult.value : null;
  const formatError =
    formatResult?.selection === selection ? formatResult.error : "";
  const formatBusy =
    !!selection.productId && formatResult?.selection !== selection;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [opening, startOpening] = useTransition();
  const scope = useRef<AbortController | null>(null);
  const lock = useRef(false);
  const fail = useCallback(
    (failure: unknown) => {
      if (accessError(failure)) invalidate(failure);
      else setError(errorMessage(failure));
    },
    [invalidate],
  );
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    Promise.all([
      transport.selectionContext(galleryId, shareId, controller.signal),
      api.get<Format[]>("/api/studio/projects/formats", {
        signal: controller.signal,
      }),
      transport.list({ galleryId, shareId }, controller.signal),
      transport.list({ galleryId, shareId, archived: true }, controller.signal),
    ])
      .then(([next, choices, active, archived]) => {
        if (controller.signal.aborted) return;
        setContext(next);
        setFormats(choices);
        setTitle(
          (value) =>
            value ||
            `${next.gallery.clientName} · ${next.gallery.title}`.slice(0, 120),
        );
        setExisting(active.items[0] ?? archived.items[0] ?? null);
        setError("");
        setConflict(false);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) fail(failure);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [transport, galleryId, shareId, revision, fail]);
  useEffect(() => {
    if (!selection.productId) return;
    const controller = new AbortController();
    // Only configuration edits trigger this request, never photo/canvas gestures.
    const timer = setTimeout(() => {
      void api
        .post<Configuration>("/api/studio/projects/configuration", selection, {
          signal: controller.signal,
        })
        .then((value) => {
          if (!controller.signal.aborted)
            setFormatResult({ selection, value, error: "" });
        })
        .catch((failure) => {
          if (!controller.signal.aborted) {
            if (accessError(failure)) invalidate(failure);
            else
              setFormatResult({
                selection,
                value: null,
                error: errorMessage(failure),
              });
          }
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [selection, invalidate]);
  const open = (album: BusinessAlbum) =>
    startOpening(() => router.push(albumHref(album.id, businessId)));
  async function create(retry = false) {
    const signal = scope.current?.signal;
    if (
      !context ||
      !signal ||
      signal.aborted ||
      lock.current ||
      conflict ||
      (!retry && !summary)
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const album = await workflow.run(
        retry
          ? undefined
          : {
              title: title.trim(),
              occasion,
              selection,
              requestId: crypto.randomUUID(),
              source: {
                galleryId,
                shareId,
                selectionVersion: context.selection.version,
              },
            },
        signal,
      );
      if (signal.aborted) return;
      setUncertain(false);
      setExisting(album);
      open(album);
    } catch (failure) {
      if (signal.aborted) return;
      setUncertain(workflow.hasPending());
      setConflict(failure instanceof ApiError && failure.status === 409);
      fail(failure);
    } finally {
      lock.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }
  const galleryLink = businessHref(
    `/business/galleries/${galleryId}`,
    businessId,
  );
  if (loading)
    return <BusinessLoading label="Preparing your client’s album…" />;
  if (!context)
    return (
      <BusinessNotice title="The selection could not be opened">
        <p role="alert">
          {error || "Use a submitted selection from your own client gallery."}
        </p>
        <Button
          className="business-button business-secondary"
          color="secondary"
          onPress={() => {
            setLoading(true);
            setRevision((value) => value + 1);
          }}
        >
          Try again
        </Button>
        <Link href={galleryLink}>Back to gallery</Link>
      </BusinessNotice>
    );
  if (existing)
    return (
      <BusinessNotice title="Your client’s album is ready to open">
        <p>
          {existing.title} · {existing.source.photoCount} selected photos. This
          selection already has an album; no duplicate will be created.
        </p>
        {existing.archivedAt ? (
          <>
            <p>
              This album is archived. Restore it from Business albums to
              continue editing.
            </p>
            <Link
              className="business-link-button"
              href={businessHref("/business/albums", businessId)}
            >
              Open business albums
            </Link>
          </>
        ) : (
          <Button
            className="business-button"
            isLoading={opening}
            onPress={() => open(existing)}
          >
            {opening ? "Opening your designer…" : "Open album"}
          </Button>
        )}
        <Link href={galleryLink}>Back to gallery</Link>
      </BusinessNotice>
    );
  const count = context.selection.photoIds.length;
  const submitted = context.selection.status === "SUBMITTED";
  const sufficient = !!summary && count >= summary.minimumPhotos;
  const locked = busy || opening || uncertain;
  const format = formats.find((value) => value.id === selection.productId);
  return (
    <section className="business-album-setup">
      <Link className="business-text-link" href={galleryLink}>
        ← Back to client gallery
      </Link>
      <BusinessAlbumSteps current="Album details" />
      <header className="business-page-heading">
        <p className="business-eyebrow">From selection to story</p>
        <h1>Give their photographs a home.</h1>
        <p>
          Choose the album format. Your client’s confirmed photos come with
          it—no uploading them again.
        </p>
      </header>
      <div className="business-album-columns">
        <form
          className="business-form"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <fieldset
            className="business-album-fields"
            disabled={locked || !submitted}
          >
            <Input
              label="Album name"
              name="albumName"
              value={title}
              onChange={setTitle}
              isRequired
              maxLength={120}
              isDisabled={locked || !submitted}
              hint="For your business workspace. Cover text is set separately below."
            />
            <label className="business-field">
              Occasion
              <select
                value={occasion}
                onChange={(event) =>
                  setOccasion(event.target.value as Occasion)
                }
              >
                {Object.entries(occasions).map(([id, label]) => (
                  <option value={id} key={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="business-field">
              Album format
              <select
                required
                value={selection.productId}
                onChange={(event) => {
                  const next = formats.find(
                    (value) => value.id === event.target.value,
                  );
                  setSelection((value) => ({
                    ...value,
                    productId: event.target.value,
                    choices: Object.fromEntries(
                      (next?.groups ?? [])
                        .filter(
                          (group) => group.required || group.defaultOptionId,
                        )
                        .map((group) => [
                          group.id,
                          group.defaultOptionId || group.options[0]?.id || "",
                        ]),
                    ),
                  }));
                }}
              >
                <option value="">Choose an album</option>
                {formats.map((value) => (
                  <option value={value.id} key={value.id}>
                    {value.name}
                  </option>
                ))}
              </select>
            </label>
            {format?.groups.map((group) => (
              <label className="business-field" key={group.id}>
                {group.label}
                <select
                  required={group.required}
                  value={selection.choices[group.id] || ""}
                  onChange={(event) =>
                    setSelection((value) => ({
                      ...value,
                      choices: {
                        ...value.choices,
                        [group.id]: event.target.value,
                      },
                    }))
                  }
                >
                  <option value="">
                    {group.required ? "Choose an option" : "None"}
                  </option>
                  {group.options.map((option) => (
                    <option value={option.id} key={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <Input
              label="Cover text"
              value={selection.personalText}
              onChange={(personalText) =>
                setSelection((value) => ({ ...value, personalText }))
              }
              maxLength={120}
              isDisabled={locked || !submitted}
              hint="Optional. This does not change the album name."
            />
          </fieldset>
          {formatBusy && selection.productId && (
            <p role="status">Checking your album format…</p>
          )}
          {formatError && <p role="alert">{formatError}</p>}
          {!formats.length && (
            <p role="status">No album formats are available right now.</p>
          )}
          {!submitted && (
            <p role="alert">
              This is a saved draft, not a final selection. Ask your client to
              submit before creating an album.
            </p>
          )}
          {summary && !sufficient && (
            <p role="alert">
              This format needs {summary.minimumPhotos} photos. The final
              selection has {count}; choose a smaller supported format. The
              client’s final selection will not be changed.
            </p>
          )}
          {error && (
            <div className="business-feedback" role="alert">
              <p>{error}</p>
              {uncertain && (
                <p>
                  The album may already exist. Retry the original request; your
                  details are locked to prevent a duplicate.
                </p>
              )}
              {conflict && (
                <p>
                  Review the current selection and any existing album before
                  starting again. Your entered details are kept.
                </p>
              )}
            </div>
          )}
          <div className="business-form-actions">
            <Button
              type="submit"
              className="business-button"
              isLoading={busy || opening}
              isDisabled={
                locked || conflict || !submitted || !sufficient || !title.trim()
              }
            >
              {opening
                ? "Opening your designer…"
                : busy
                  ? "Creating your album…"
                  : "Create album & start designing"}
            </Button>
            {uncertain && (
              <Button
                className="business-button business-secondary"
                color="secondary"
                isLoading={busy}
                onPress={() => void create(true)}
              >
                Retry original request
              </Button>
            )}
            {conflict && (
              <Button
                className="business-button business-secondary"
                color="secondary"
                onPress={() => {
                  workflow.reset();
                  setUncertain(false);
                  setLoading(true);
                  setRevision((value) => value + 1);
                }}
              >
                Review latest selection
              </Button>
            )}
          </div>
        </form>
        <aside
          className="business-album-context"
          aria-label="Confirmed client selection"
        >
          <p className="business-eyebrow">Your starting point</p>
          <h2>{context.gallery.clientName}</h2>
          <p>{context.gallery.title}</p>
          <dl className="business-details">
            <div>
              <dt>Confirmed photos</dt>
              <dd>{count}</dd>
            </div>
            <div>
              <dt>Selection version</dt>
              <dd>{context.selection.version}</dd>
            </div>
            <div>
              <dt>Business ownership</dt>
              <dd>Separate from personal albums</dd>
            </div>
          </dl>
          <p className="business-field-hint">
            Only these selected photographs are included. Private originals and
            their existing previews are reused.
          </p>
          {summary && <ConfigurationSummary value={summary} />}
          <p className="business-footnote">
            Design and preview are available here. Client design approval and
            business ordering will be added separately.
          </p>
        </aside>
      </div>
    </section>
  );
}
