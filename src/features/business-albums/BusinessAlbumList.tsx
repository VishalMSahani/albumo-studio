/* eslint-disable @next/next/no-img-element -- Private signed previews bypass the public image optimizer. */
"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BusinessAlbum } from "../../../../packages/business-album-contracts/index";
import { Button } from "@/components/base/buttons/button";
import {
  BusinessLoading,
  BusinessNotice,
  useBusiness,
} from "@/features/business/BusinessProvider";
import { accessError, businessHref } from "@/features/business/api";
import { errorMessage } from "@/lib/api-client";
import { albumHref, createBusinessAlbumApi } from "./api";

export function BusinessAlbumList() {
  const { business } = useBusiness();
  if (business.status !== "ACTIVE")
    return (
      <BusinessNotice title="Activate your business to use albums">
        <p>
          Finish your profile, then create albums from your clients’ final
          selections.
        </p>
        <Link
          className="business-link-button"
          href={businessHref("/business/onboarding", business.businessId)}
        >
          Complete setup
        </Link>
      </BusinessNotice>
    );
  return <AlbumList key={business.businessId} />;
}
function AlbumList() {
  const { business, invalidate } = useBusiness();
  const transport = useMemo(
    () => createBusinessAlbumApi(business.businessId),
    [business.businessId],
  );
  const [archived, setArchived] = useState(false);
  const [items, setItems] = useState<BusinessAlbum[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const scope = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    const refresh = async () => {
      if (document.hidden || lock.current) return;
      const current = ++generation.current;
      try {
        const result = await transport.list({ archived }, controller.signal);
        if (controller.signal.aborted || current !== generation.current) return;
        setItems(result.items);
        setCursor(result.nextCursor);
        setError("");
      } catch (failure) {
        if (controller.signal.aborted || current !== generation.current) return;
        if (accessError(failure)) invalidate(failure);
        else setError(errorMessage(failure));
      } finally {
        if (!controller.signal.aborted && current === generation.current)
          setLoading(false);
      }
    };
    void refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [archived, reload, transport, invalidate]);
  function refreshAlbums() {
    setLoading(true);
    setItems([]);
    setCursor(null);
    setReload((value) => value + 1);
  }
  async function loadMore() {
    const signal = scope.current?.signal;
    if (!cursor || !signal || signal.aborted || lock.current) return;
    lock.current = true;
    generation.current++;
    setMore(true);
    try {
      const result = await transport.list({ archived, after: cursor }, signal);
      if (signal.aborted) return;
      generation.current++;
      setItems((previous) => [
        ...previous,
        ...result.items.filter(
          (item) => !previous.some((known) => known.id === item.id),
        ),
      ]);
      setCursor(result.nextCursor);
      setError("");
    } catch (failure) {
      if (!signal.aborted) {
        if (accessError(failure)) invalidate(failure);
        else setError(errorMessage(failure));
      }
    } finally {
      lock.current = false;
      if (!signal.aborted) setMore(false);
    }
  }
  async function archive(album: BusinessAlbum) {
    const signal = scope.current?.signal;
    if (!signal || signal.aborted || lock.current) return;
    lock.current = true;
    generation.current++;
    setWorking(album.id);
    setNotice("");
    try {
      await transport.archive(album, !archived, signal);
      if (signal.aborted) return;
      setNotice(
        archived
          ? "Album restored. Find it in Active."
          : "Album archived. Its photos and source selection are retained.",
      );
      refreshAlbums();
    } catch (failure) {
      if (!signal.aborted) {
        if (accessError(failure)) invalidate(failure);
        else
          setError(
            `${errorMessage(failure)} Refresh the albums to check the saved state before trying again.`,
          );
      }
    } finally {
      lock.current = false;
      if (!signal.aborted) setWorking(null);
    }
  }
  return (
    <section className="business-albums">
      <header className="business-page-heading">
        <p className="business-eyebrow">Client stories, in one place</p>
        <h1>Your business albums</h1>
        <p>
          Design albums from confirmed client selections. Originals stay
          private, and personal albums stay separate.
        </p>
        <Link
          className="business-link-button"
          href={businessHref("/business/galleries", business.businessId)}
        >
          Choose a client selection →
        </Link>
      </header>
      <div
        className="business-album-shelves"
        role="group"
        aria-label="Album shelves"
      >
        {[false, true].map((value) => (
          <Button
            color="secondary"
            className="business-button business-secondary"
            key={String(value)}
            aria-pressed={archived === value}
            isDisabled={!!working || more}
            onPress={() => {
              if (archived === value) return;
              setLoading(true);
              setItems([]);
              setCursor(null);
              setArchived(value);
            }}
          >
            {value ? "Archived" : "Active"}
          </Button>
        ))}
      </div>
      {notice && (
        <p className="business-feedback" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div className="business-feedback" role="alert">
          <p>{error}</p>
          <Button
            color="secondary"
            className="business-button business-secondary"
            isDisabled={!!working || more}
            onPress={refreshAlbums}
          >
            Refresh albums
          </Button>
        </div>
      )}
      {loading ? (
        <BusinessLoading label="Finding your business albums…" />
      ) : !items.length && !error ? (
        <div className="business-album-empty">
          <h2>
            {archived
              ? "No archived albums"
              : "Their next album starts with a selection."}
          </h2>
          <p>
            {archived
              ? "Archived albums will remain here with their original client selection."
              : "Open a client gallery and choose a submitted final selection to create your first business album."}
          </p>
          <Link
            className="business-text-link"
            href={businessHref("/business/galleries", business.businessId)}
          >
            Open client galleries
          </Link>
        </div>
      ) : (
        <div className="business-album-grid">
          {items.map((album) => (
            <article className="business-album-card" key={album.id}>
              <div className="business-album-cover">
                {album.coverPreviewUrl ? (
                  <img
                    src={album.coverPreviewUrl}
                    alt={`Cover of ${album.title}`}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span>No cover preview yet</span>
                )}
              </div>
              <div className="business-album-card-body">
                <p className="business-eyebrow">{album.source.clientName}</p>
                <h2>{album.title}</h2>
                <p>
                  {album.configuration.pageCount} pages ·{" "}
                  {album.source.photoCount} selected photos
                </p>
                <p className="business-field-hint">
                  {album.source.galleryTitle} · selection v
                  {album.source.selectionVersion}
                </p>
                <div className="business-actions">
                  <Link
                    className="business-link-button"
                    href={albumHref(album.id, business.businessId)}
                  >
                    {archived ? "View album" : "Continue designing"}
                  </Link>
                  <Button
                    className="business-button business-secondary"
                    color="secondary"
                    isLoading={working === album.id}
                    isDisabled={!!working || more}
                    onPress={() => void archive(album)}
                  >
                    {archived ? "Restore" : "Archive"}
                  </Button>
                </div>
                <Link
                  className="business-text-link"
                  href={businessHref(
                    `/business/galleries/${album.source.galleryId}`,
                    business.businessId,
                  )}
                >
                  View source selection
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
      {cursor && !loading && (
        <Button
          className="business-button business-secondary"
          color="secondary"
          isLoading={more}
          isDisabled={!!working}
          onPress={() => void loadMore()}
        >
          Load more albums
        </Button>
      )}
      <p className="business-footnote">
        Business ordering and client design approval are separate upcoming
        steps—not unlocked by creating an album.
      </p>
    </section>
  );
}
