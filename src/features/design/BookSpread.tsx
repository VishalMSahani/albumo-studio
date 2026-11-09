/* eslint-disable @next/next/no-img-element -- Private signed photo previews. */
"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/base/buttons/button";
import type { AlbumDocument, DesignPhoto, Placement } from "./document";
import { pageStyle } from "./page-appearance";

type Props = {
  document: AlbumDocument;
  photos: DesignPhoto[];
  active: number;
  slot: number;
  ratio: number;
  widthIn: number;
  preview: boolean;
  editable: boolean;
  guides?: { x: number; y: number };
  onSelect: (page: number, slot: number) => void;
  onPlace: (photo: Placement, page: number, slot: number) => void;
};

export function BookSpread({
  document: doc,
  photos,
  active,
  slot,
  ratio,
  widthIn,
  preview,
  editable,
  guides,
  onSelect,
  onPlace,
}: Props) {
  const [turn, setTurn] = useState<{
    from: number;
    forward: boolean;
    key: number;
  } | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const book = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLElement>(null);
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const [textOverflow, setTextOverflow] = useState(false);
  const [zoom, setZoom] = useState(100);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(element);
      setAvailable({
        width:
          element.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight),
        height:
          element.clientHeight -
          parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom),
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const root = book.current;
    if (!root) return;
    const fields = root.querySelectorAll<HTMLElement>(
      ":scope > .book-page .album-cover-title, :scope > .book-page .album-caption",
    );
    const check = () =>
      setTextOverflow(
        Array.from(fields).some(
          (field) =>
            field.scrollHeight > field.clientHeight + 1 ||
            field.scrollWidth > field.clientWidth + 1,
        ),
      );
    const observer = new ResizeObserver(check);
    fields.forEach((field) => observer.observe(field));
    check();
    return () => observer.disconnect();
  }, [doc, active, ratio]);
  const spread = active < 0 ? 0 : Math.floor(active / 2) + 1;
  useEffect(() => {
    const rail = strip.current;
    const selected = rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!rail || !selected) return;
    const item = selected.getBoundingClientRect();
    const bounds = rail.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) {
      rail.scrollLeft +=
        item.left - bounds.left - (bounds.width - item.width) / 2;
    }
  }, [spread]);
  const spreadRatio = ratio * (spread === 0 ? 1 : 2);
  const fittedWidth = Math.max(
    1,
    Math.min(available.width, available.height * spreadRatio),
  );
  const count = Math.ceil(doc.pages.length / 2);
  const first = (spread - 1) * 2;
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  function navigate(next: number) {
    if (next < 0 || next > count || next === spread) return;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      setTurn({ from: spread, forward: next > spread, key: Date.now() });
    onSelect(next === 0 ? -1 : (next - 1) * 2, 0);
  }
  function leaf(index: number, decorative = false) {
    const cover = index < 0;
    const page = cover ? null : doc.pages[index];
    if (!cover && !page)
      return <div className="book-endpaper" style={{ aspectRatio: ratio }} />;
    const appearance =
      page?.appearance ?? (cover ? doc.cover.appearance : undefined);
    const positions = page ? page.photos : [doc.cover.photo];
    const readonly = preview || decorative || !editable;
    return (
      <div
        className={`album-canvas book-page template-${doc.template} ${cover ? "cover-page" : `inner-page ${page?.caption ? "has-caption" : ""}`} ${appearance?.margin === 0 ? "borderless" : ""} ${!readonly && active === index ? "active-page" : ""}`}
        style={
          {
            "--album-ratio": String(ratio),
            ...pageStyle(appearance, cover, !!page?.caption, widthIn),
            "--safe-x": `${guides?.x ?? 0}%`,
            "--safe-y": `${guides?.y ?? 0}%`,
          } as CSSProperties
        }
      >
        <div className="album-photos">
          {Array.from(
            { length: page?.layout === "duo" ? 2 : 1 },
            (_, space) => {
              const placement = positions[space];
              const photo = placement && byId.get(placement.assetId);
              const content = photo ? (
                <img
                  src={photo.previewUrl}
                  decoding="async"
                  alt={decorative ? "" : photo.filename}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  style={{
                    objectPosition: `${placement!.x}% ${placement!.y}%`,
                  }}
                />
              ) : (
                <span>Choose a photo</span>
              );
              return readonly ? (
                <div className="album-slot" key={space}>
                  {content}
                </div>
              ) : (
                <button
                  key={space}
                  type="button"
                  className={`album-slot ${active === index && slot === space ? "selected-slot" : ""}`}
                  aria-label={`Select ${cover ? "cover" : `page ${index + 1}`} photo space ${space + 1}`}
                  aria-pressed={active === index && slot === space}
                  onClick={() => onSelect(index, space)}
                  onDragOver={(event) => {
                    if (
                      event.dataTransfer.types.includes(
                        "application/albumo-photo",
                      )
                    )
                      event.preventDefault();
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const assetId = event.dataTransfer.getData(
                      "application/albumo-photo",
                    );
                    if (byId.has(assetId)) {
                      onSelect(index, space);
                      onPlace({ assetId, x: 50, y: 50 }, index, space);
                    }
                  }}
                >
                  {content}
                </button>
              );
            },
          )}
        </div>
        {cover ? (
          <div className="album-cover-title">
            <span>ALBUMO</span>
            <h2>{doc.cover.title}</h2>
            <p>A story worth keeping.</p>
          </div>
        ) : (
          <p className="album-caption">{page?.caption}</p>
        )}
        {guides && <div className="print-safe-guide" aria-hidden="true" />}
        <span className="page-paper-shade" aria-hidden="true" />
      </div>
    );
  }
  const label =
    spread === 0
      ? "Front cover"
      : `Pages ${first + 1}–${Math.min(first + 2, doc.pages.length)} of ${doc.pages.length}`;
  return (
    <div className="book-viewer">
      <div className="book-view-tools" aria-label="Book view controls">
        <Button
          color="tertiary"
          aria-label="Zoom out"
          isDisabled={zoom <= 100}
          onPress={() => setZoom((value) => value - 25)}
        >
          −
        </Button>
        <Button
          color="tertiary"
          aria-label="Fit book to workspace"
          onPress={() => setZoom(100)}
        >
          {zoom === 100 ? "Fit" : `${zoom}%`}
        </Button>
        <Button
          color="tertiary"
          aria-label="Zoom in"
          isDisabled={zoom >= 200}
          onPress={() => setZoom((value) => value + 25)}
        >
          +
        </Button>
      </div>
      <div
        ref={stage}
        className={`book-stage ${zoom > 100 ? "is-zoomed" : ""}`}
        role="region"
        aria-label="Album book preview. Use left and right arrows to turn pages."
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            navigate(spread + (event.key === "ArrowRight" ? 1 : -1));
          }
        }}
        onPointerDown={(event) => {
          if (preview && zoom === 100 && event.isPrimary)
            touch.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerCancel={() => {
          touch.current = null;
        }}
        onPointerUp={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const dx = event.clientX - start.x;
          if (
            Math.abs(dx) > 45 &&
            Math.abs(dx) > Math.abs(event.clientY - start.y) * 1.5
          )
            navigate(spread + (dx < 0 ? 1 : -1));
        }}
      >
        <div className="book-stage-inner">
          <div
            ref={book}
            className={`book-object ${spread === 0 ? "closed-book" : "open-book"}`}
            style={
              {
                "--book-ratio": ratio,
                "--spread-ratio": ratio * (spread === 0 ? 1 : 2),
                width: (fittedWidth * zoom) / 100,
              } as CSSProperties
            }
          >
            {spread === 0 ? (
              leaf(-1)
            ) : (
              <>
                {leaf(first)}
                {leaf(first + 1)}
                <span className="book-gutter" aria-hidden="true" />
              </>
            )}
            {turn && turn.from > 0 && spread > 0 && (
              <div
                key={turn.key}
                className={`turn-leaf ${turn.forward ? "turn-forward" : "turn-back"}`}
                aria-hidden="true"
                onAnimationEnd={() => setTurn(null)}
              >
                <div className="leaf-front">
                  {leaf((turn.from - 1) * 2 + (turn.forward ? 1 : 0), true)}
                </div>
                <div className="leaf-back">
                  {leaf(first + (turn.forward ? 0 : 1), true)}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {textOverflow && (
        <p className="book-text-warning" role="status">
          Text is cut off on this spread. Shorten it or reduce the font size.
        </p>
      )}
      <div className="page-navigation">
        <Button
          color="tertiary"
          isDisabled={spread === 0}
          onPress={() => navigate(spread - 1)}
        >
          ← Previous
        </Button>
        <span role="status" aria-live="polite">
          {label}
        </span>
        <Button
          color="tertiary"
          isDisabled={spread === count}
          onPress={() => navigate(spread + 1)}
        >
          Next →
        </Button>
      </div>
      <nav ref={strip} className="page-strip" aria-label="Album spreads">
        {Array.from({ length: count + 1 }, (_, index) => (
          <Button
            key={index}
            color={spread === index ? "primary" : "secondary"}
            aria-current={spread === index ? "page" : undefined}
            aria-label={
              index === 0
                ? "Cover"
                : `Pages ${index * 2 - 1} and ${Math.min(index * 2, doc.pages.length)}`
            }
            onPress={() => navigate(index)}
          >
            <span
              className={`spread-thumbnail template-${doc.template}`}
              aria-hidden="true"
            >
              {(index === 0
                ? [[doc.cover.photo]]
                : [
                    doc.pages[(index - 1) * 2]?.photos ?? [],
                    doc.pages[(index - 1) * 2 + 1]?.photos ?? [],
                  ]
              ).map((placements, side) => (
                <span className="thumbnail-page" key={side}>
                  {placements.map((placement, position) => {
                    const photo = placement && byId.get(placement.assetId);
                    return photo ? (
                      <img
                        key={position}
                        src={photo.previewUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        style={{
                          objectPosition: `${placement!.x}% ${placement!.y}%`,
                        }}
                      />
                    ) : null;
                  })}
                </span>
              ))}
            </span>
            <span>
              {index === 0
                ? "Cover"
                : `${index * 2 - 1}–${Math.min(index * 2, doc.pages.length)}`}
            </span>
          </Button>
        ))}
      </nav>
    </div>
  );
}
