"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  GalleryList as GalleryListData,
  GalleryStatus,
} from "../../../../packages/gallery-contracts/index";
import { Button } from "@/components/base/buttons/button";
import {
  BusinessLoading,
  useBusiness,
} from "@/features/business/BusinessProvider";
import { accessError, businessHref } from "@/features/business/api";
import { ApiError, errorMessage } from "@/lib/api-client";
import { createGalleryApi } from "./api";
import { GalleryAccess } from "./GalleryAccess";
import { galleryDate, validateGalleryFields } from "./helpers";
import { MutationFeedback, useGalleryMutation } from "./useGalleryMutation";

export function GalleryList() {
  return (
    <GalleryAccess>
      <GalleryListContent />
    </GalleryAccess>
  );
}
function GalleryListContent() {
  const { business, invalidate } = useBusiness();
  const api = useMemo(
    () => createGalleryApi(business.businessId),
    [business.businessId],
  );
  const router = useRouter();
  const [data, setData] = useState<GalleryListData | null>(null);
  const [filters, setFilters] = useState<{
    page: number;
    limit: number;
    status: GalleryStatus | "";
    search: string;
  }>({ page: 1, limit: 20, status: "", search: "" });
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");
  const [formError, setFormError] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const active = useRef<AbortController | null>(null);
  const mutation = useGalleryMutation();
  const load = useCallback(
    (signal: AbortSignal) =>
      api
        .list(filters, signal)
        .then((next) => {
          if (signal.aborted) return;
          if (
            next.galleries.some((row) => row.businessId !== business.businessId)
          )
            throw new ApiError(
              "Gallery ownership could not be confirmed.",
              403,
            );
          setData(next);
          setError("");
        })
        .catch((failure) => {
          if (signal.aborted) return;
          setData(null);
          if (accessError(failure)) invalidate(failure);
          else setError(errorMessage(failure));
          throw failure;
        })
        .finally(() => {
          if (!signal.aborted) setLoading(false);
        }),
    [api, filters, business.businessId, invalidate],
  );
  useEffect(() => {
    const abort = new AbortController();
    active.current = abort;
    void load(abort.signal).catch(() => {});
    const focus = () => {
      if (!document.hidden) void load(abort.signal).catch(() => {});
    };
    window.addEventListener("focus", focus);
    return () => {
      abort.abort();
      window.removeEventListener("focus", focus);
    };
  }, [load]);
  function reload() {
    if (active.current) {
      setLoading(true);
      void load(active.current.signal).catch(() => {});
    }
  }
  function create() {
    const validation = validateGalleryFields(title, clientName);
    setFormError(validation);
    if (validation || mutation.blocked) return;
    const body = Object.freeze({
      title: title.trim(),
      clientName: clientName.trim(),
      requestId: crypto.randomUUID(),
    });
    mutation.request({
      label: "Gallery creation",
      execute: (signal) => api.create(body, signal),
      accept: (next) => {
        if (next.gallery.businessId !== business.businessId)
          throw new ApiError("Gallery ownership could not be confirmed.", 403);
        router.push(
          businessHref(
            `/business/galleries/${encodeURIComponent(next.gallery.id)}`,
            business.businessId,
          ),
        );
      },
    });
  }
  return (
    <div className="business-content">
      <header className="business-page-heading">
        <p className="business-eyebrow">Client galleries</p>
        <h1>Galleries</h1>
        <p>
          A private place for your clients to view photos and confirm their
          selection. Start in draft; publish when every photo is ready.
        </p>
      </header>
      <section
        className="gallery-section"
        aria-labelledby="new-gallery-heading"
      >
        <h2 id="new-gallery-heading">Create a gallery</h2>
        <form
          className="gallery-create"
          aria-busy={mutation.busy}
          onSubmit={(event) => {
            event.preventDefault();
            create();
          }}
        >
          <fieldset disabled={mutation.blocked}>
            <div className="gallery-fields">
              <label className="business-field">
                Gallery title
                <input
                  name="title"
                  required
                  maxLength={200}
                  value={title}
                  aria-describedby="gallery-create-error"
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label className="business-field">
                Client name
                <input
                  name="clientName"
                  required
                  maxLength={200}
                  value={clientName}
                  aria-describedby="gallery-create-error"
                  onChange={(event) => setClientName(event.target.value)}
                />
              </label>
            </div>
          </fieldset>
          <p id="gallery-create-error" role="alert">
            {formError}
          </p>
          <Button
            type="submit"
            className="business-button"
            isDisabled={mutation.blocked}
            isLoading={mutation.busy}
          >
            Create draft gallery
          </Button>
        </form>
        <MutationFeedback mutation={mutation} />
        {mutation.conflict && (
          <div className="gallery-review">
            <p>
              Reload the authoritative gallery list, then review before creating
              a new request.
            </p>
            <Button
              className="business-button business-secondary"
              color="secondary"
              isLoading={reviewing}
              onPress={() => {
                if (!active.current) return;
                setReviewing(true);
                setReviewed(false);
                void load(active.current.signal)
                  .then(() => setReviewed(true))
                  .catch(() => {})
                  .finally(() => setReviewing(false));
              }}
            >
              Review latest galleries
            </Button>
            {reviewed && (
              <Button
                color="secondary"
                className="business-button business-secondary"
                onPress={() => {
                  mutation.resolveConflict();
                  setReviewed(false);
                }}
              >
                Use reviewed list
              </Button>
            )}
          </div>
        )}
      </section>
      <section
        className="gallery-section"
        aria-labelledby="gallery-list-heading"
      >
        <div className="business-section-heading">
          <h2 id="gallery-list-heading">Your galleries</h2>
          <Button
            className="business-button business-secondary"
            color="secondary"
            onPress={reload}
            isDisabled={loading}
          >
            Refresh
          </Button>
        </div>
        <form
          className="gallery-filters"
          onSubmit={(event) => {
            event.preventDefault();
            setLoading(true);
            setFilters((previous) => ({
              ...previous,
              search: search.trim(),
              page: 1,
            }));
          }}
        >
          <label className="business-field">
            Search galleries
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Title or client name"
            />
          </label>
          <label className="business-field">
            Status
            <select
              value={filters.status}
              onChange={(event) => {
                setLoading(true);
                setFilters((previous) => ({
                  ...previous,
                  status: event.target.value as GalleryStatus | "",
                  page: 1,
                }));
              }}
            >
              <option value="">All statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="LIVE">Live</option>
              <option value="CLOSED">Closed</option>
            </select>
          </label>
          <Button
            type="submit"
            color="secondary"
            className="business-button business-secondary"
          >
            Search
          </Button>
        </form>
        {loading ? (
          <BusinessLoading label="Loading galleries…" />
        ) : error ? (
          <div className="gallery-feedback">
            <p role="alert">{error}</p>
            <Button
              className="business-button business-secondary"
              color="secondary"
              onPress={reload}
            >
              Try again
            </Button>
          </div>
        ) : !data?.galleries.length ? (
          <p className="gallery-empty">
            {filters.search || filters.status
              ? "No galleries match these filters."
              : "No galleries yet. Create your first draft above."}
          </p>
        ) : (
          <ul data-gallery-list className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {data.galleries.map((gallery) => (
              <li key={gallery.id} className="min-w-0">
                <Link
                  className="group block h-full overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default outline-none transition-[border-color,box-shadow] hover:border-accent-600 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-border-focus-ring motion-reduce:transition-none"
                  href={businessHref(
                    `/business/galleries/${encodeURIComponent(gallery.id)}`,
                    business.businessId,
                  )}
                >
                  <div className="relative aspect-square bg-background-secondary-default">
                    {gallery.coverThumbnailUrl ? <Image src={gallery.coverThumbnailUrl} alt="" fill unoptimized referrerPolicy="no-referrer" className="object-cover" sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 25vw" /> : <span className="grid h-full place-items-center text-caption-1-medium text-text-tertiary">{gallery.photoCount ? "Preparing previews" : "Add photos"}</span>}
                    <span className="absolute bottom-2 left-2 rounded-full bg-background-primary-default/90 px-2.5 py-1 text-caption-1-semibold capitalize text-text-primary backdrop-blur-sm">{gallery.status.toLowerCase()}</span>
                  </div>
                  <div className="space-y-1.5 p-3 sm:p-4">
                    <h3 className="truncate text-body-2-semibold text-text-primary">{gallery.title}</h3>
                    <p className="truncate text-caption-1-regular text-text-secondary">{gallery.clientName}</p>
                    <p className="text-caption-1-regular text-text-tertiary">{gallery.readyPhotoCount} of {gallery.photoCount} ready</p>
                    <time className="block text-caption-1-regular text-text-tertiary" dateTime={gallery.updatedAt}>Updated {galleryDate(gallery.updatedAt)}</time>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {data && data.pagination.totalPages > 1 && (
          <nav className="gallery-pagination" aria-label="Gallery pages">
            <Button
              color="secondary"
              className="business-button business-secondary"
              isDisabled={loading || data.pagination.page <= 1}
              onPress={() => {
                setLoading(true);
                setFilters((previous) => ({
                  ...previous,
                  page: previous.page - 1,
                }));
              }}
            >
              Previous page
            </Button>
            <p role="status">
              Page {data.pagination.page} of {data.pagination.totalPages} ·{" "}
              {data.pagination.total} galleries
            </p>
            <Button
              color="secondary"
              className="business-button business-secondary"
              isDisabled={
                loading || data.pagination.page >= data.pagination.totalPages
              }
              onPress={() => {
                setLoading(true);
                setFilters((previous) => ({
                  ...previous,
                  page: previous.page + 1,
                }));
              }}
            >
              Next page
            </Button>
          </nav>
        )}
      </section>
    </div>
  );
}
