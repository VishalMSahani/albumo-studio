"use client";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ImgHTMLAttributes,
} from "react";
import { cx } from "@/utils/cx";
import { RiCheckLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import type { AlbumDocument, DesignPhoto, Placement } from "./document";
import { CoverOverlay, SafeGuide, type CoverEdit } from "./CoverOverlay";
import { CoverSide, CoverSpread } from "./CoverArtwork";
import { bookSpreads, DISPLAY_SPINE_RATIO } from "./cover-model";
import { PageArtwork, frameStyle } from "./PageArtwork";
import { PrivatePhoto } from "../collection/PrivatePhoto";
import { pageFrames, photoAt, type LayoutFields } from "./layout-model";
import {
  ExtraObjects,
  ObjectHandle,
  type ObjectSelection,
} from "./CanvasObjects";
import type { StudioElement } from "./document";
import { PhotoPanHandle } from "./PhotoPanHandle";
import {
  motionBounds,
  outsideSafeArea,
  type LibraryItem,
  type Point,
} from "./editing-geometry";
import type { DesignActions } from "./object-commands";
import { pageStyle } from "./page-appearance";

const renderPrivateArtworkPhoto = (
  props: ImgHTMLAttributes<HTMLImageElement>,
) => (
  <PrivatePhoto
    {...props}
    src={String(props.src || "")}
    alt={props.alt || ""}
  />
);
const renderPrivateThumbnail = (props: ImgHTMLAttributes<HTMLImageElement>) => (
  <PrivatePhoto
    {...props}
    src={String(props.src || "")}
    alt=""
    rendition="thumbnail"
  />
);

type Props = {
  cropMode?: boolean;
  onCropMode?: (value: boolean) => void;
  onLibraryDrop?: (item: LibraryItem, index: number, point: Point) => void;
  document: AlbumDocument;
  photos: DesignPhoto[];
  active: number;
  slot: number;
  ratio: number;
  widthIn: number;
  preview: boolean;
  editable: boolean;
  guides?: { x: number; y: number };
  coverEdit?: CoverEdit;
  allowTrim?: boolean;
  onTrimChange?: (allow: boolean) => void;
  onToggleGuides?: () => void;
  estimatedGuide?: boolean;
  elements?: StudioElement[];
  selection?: ObjectSelection | null;
  actions?: DesignActions;
  onObjectSelect?: (page: number, selection: ObjectSelection) => void;
  onPagePatch?: (page: number, patch: LayoutFields) => void;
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
  coverEdit,
  allowTrim = false,
  onTrimChange,
  onToggleGuides,
  estimatedGuide,
  onSelect,
  onPlace,
  elements = [],
  selection = null,
  onObjectSelect,
  onPagePatch,
  actions,
  cropMode = false,
  onCropMode,
  onLibraryDrop,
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
  const [loadedThumbnails, setLoadedThumbnails] = useState<ReadonlySet<number>>(
    () => new Set([0]),
  );
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const [textOverflow, setTextOverflow] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [singlePage, setSinglePage] = useState(false);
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
      ":scope > .book-page .album-cover-title, :scope > .book-page .album-caption, :scope > .book-page [data-text-id], [data-cover-spread] [data-cover-type]",
    );
    let mounted = true;
    const check = () => {
      if (!mounted) return;
      setTextOverflow(
        Array.from(fields).some(
          (field) =>
            field.scrollHeight > field.clientHeight + 1 ||
            field.scrollWidth > field.clientWidth + 1,
        ),
      );
    };
    const observer = new ResizeObserver(check);
    fields.forEach((field) => observer.observe(field));
    check();
    document.fonts.addEventListener("loadingdone", check);
    void document.fonts.ready.then(check);
    return () => {
      mounted = false;
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", check);
    };
  }, [doc, active, ratio]);
  const wrapped = doc.cover.wrap
    ? { ...doc.cover, wrap: doc.cover.wrap }
    : null;
  const spreads = bookSpreads(doc.pages.length, !!wrapped);
  const count = spreads.length - 1;
  const spread = Math.max(
    0,
    spreads.findIndex((pages) => pages.includes(active)),
  );
  const visible = spreads[spread];
  function spreadName(
    pages: (number | null)[],
    index: number,
    compact = false,
  ) {
    if (index === 0)
      return wrapped ? "Cover spread" : compact ? "Cover" : "Front cover";
    const [left, right] = pages;
    if (left === null)
      return compact ? "Inside front" : "Inside front cover and page 1";
    if (right === null)
      return compact
        ? "Inside back"
        : `Page ${left! + 1} and inside back cover`;
    return compact
      ? `${left! + 1}–${(right ?? left!) + 1}`
      : `Pages ${left! + 1} and ${(right ?? left!) + 1}`;
  }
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
  const singleLeaf = singlePage && active >= 0 && !preview;
  const spreadRatio =
    ratio *
    (singleLeaf
      ? 1
      : spread === 0
        ? wrapped
          ? 2 + DISPLAY_SPINE_RATIO
          : 1
        : 2);
  const fittedWidth = Math.max(
    1,
    Math.min(available.width, available.height * spreadRatio),
  );
  useEffect(() => {
    const rail = strip.current;
    if (!rail || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (!visible.length) return;
        visible.forEach((entry) => observer.unobserve(entry.target));
        setLoadedThumbnails((previous) => {
          const next = new Set(previous);
          for (const entry of visible) {
            next.add(
              Number((entry.target as HTMLElement).dataset.thumbnailSpread),
            );
          }
          return next.size === previous.size ? previous : next;
        });
      },
      { root: rail, rootMargin: "0px 96px", threshold: 0 },
    );
    rail
      .querySelectorAll<HTMLElement>("[data-thumbnail-spread]")
      .forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [count]);
  function navigate(next: number) {
    if (next < 0 || next > count || next === spread) return;
    if (
      !singleLeaf &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      setTurn((previous) => ({
        from: spread,
        forward: next > spread,
        key: (previous?.key ?? 0) + 1,
      }));
    onSelect(spreads[next].find((page) => page !== null) ?? -1, 0);
  }
  const go = (direction: -1 | 1) => {
    if (!preview && singlePage) {
      const next = active + direction;
      if (next >= -1 && next < doc.pages.length) onSelect(next, 0);
      return;
    }
    navigate(spread + direction);
  };
  const atEnd = singleLeaf ? active === doc.pages.length - 1 : spread === count;
  function leaf(index: number | null | undefined, decorative = false) {
    if (index == null)
      return (
        <div
          className="book-page"
          role={index === null && !decorative ? "group" : undefined}
          data-blank-endpaper={index === null || undefined}
          style={{ backgroundColor: "white" }}
          aria-label={
            index === null
              ? spread === 1
                ? "Inside front cover, blank"
                : "Inside back cover, blank"
              : undefined
          }
        />
      );
    const cover = index < 0;
    const page = cover ? null : doc.pages[index];
    if (!cover && !page)
      return <div className="book-endpaper" style={{ aspectRatio: ratio }} />;
    const appearance =
      page?.appearance ?? (cover ? doc.cover.appearance : undefined);
    const readonly = preview || decorative || !editable;
    return (
      <div
        data-page-canvas
        data-page-index={index}
        data-drop-enabled={
          !readonly && !(page || doc.cover).locked ? "true" : undefined
        }
        onDragOver={(event) => {
          if (readonly || (page || doc.cover).locked) return;
          if (
            event.dataTransfer.types.some(
              (t) =>
                t === "application/albumo-photo" ||
                t === "application/albumo-element",
            )
          ) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            event.currentTarget.setAttribute("data-library-drop", "true");
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            event.currentTarget.removeAttribute("data-library-drop");
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.removeAttribute("data-library-drop");
          if (readonly || (page || doc.cover).locked) return;
          const element = event.dataTransfer.getData(
              "application/albumo-element",
            ),
            photo = event.dataTransfer.getData("application/albumo-photo");
          if (!element && !photo) return;
          const rect = event.currentTarget.getBoundingClientRect();
          onLibraryDrop?.(
            { kind: element ? "element" : "photo", id: element || photo },
            index,
            {
              x: ((event.clientX - rect.left) / rect.width) * 100,
              y: ((event.clientY - rect.top) / rect.height) * 100,
            },
          );
        }}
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
        <PageArtwork
          page={page || doc.cover}
          cover={cover}
          theme={doc.template}
          widthIn={widthIn}
          photos={photos}
          elements={elements}
          renderPhoto={renderPrivateArtworkPhoto}
        />
        {!readonly &&
          !(page || doc.cover).locked &&
          pageFrames(page || doc.cover, cover).map((frame, space) => {
            const selected =
              active === index && selection?.kind === "photo" && slot === space;
            const placement = cover
              ? doc.cover.photo
              : photoAt(page!.photos, space);
            const photo = photos.find((p) => p.id === placement?.assetId);
            return selected && cropMode && placement && photo ? (
              <PhotoPanHandle
                key={space}
                frame={frame}
                slot={space}
                placement={placement}
                photo={photo}
                onCommit={(value) => onPlace(value, index, space)}
                onDone={() => onCropMode?.(false)}
              />
            ) : (
              <ObjectHandle
                key={space}
                frame={frame}
                bounds={motionBounds(page || doc.cover, cover, true, allowTrim)}
                safe={guides}
                ratio={ratio}
                targetSelector={`[data-photo-frame="${space}"]`}
                label={`Select ${cover ? "cover" : `page ${index + 1}`} photo space ${space + 1}`}
                target={{
                  page: index,
                  selection: { kind: "photo", id: String(space) },
                }}
                actions={actions}
                selected={selected}
                onSelect={() => onSelect(index, space)}
                onDoubleClick={() => {
                  if (placement) onCropMode?.(true);
                }}
                onCommit={(value) =>
                  onPagePatch?.(index, {
                    frames: pageFrames(page || doc.cover, cover).map((f, i) =>
                      i === space ? value : f,
                    ),
                  })
                }
              />
            );
          })}
        {!readonly && (
          <div
            className="editing-margin-guide"
            aria-hidden
            style={{
              ...frameStyle(
                motionBounds(
                  page || doc.cover,
                  cover,
                  selection?.kind === "photo",
                  allowTrim,
                ),
              ),
              pointerEvents: "none",
              zIndex: 55,
            }}
          />
        )}
        {!readonly && !(page || doc.cover).locked && (
          <ExtraObjects
            page={page || doc.cover}
            cover={cover}
            ratio={ratio}
            pageIndex={index}
            actions={actions}
            selection={active === index ? selection : null}
            allowTrim={allowTrim}
            cropMode={cropMode}
            onCropMode={onCropMode}
            elements={elements}
            safe={guides}
            onSelect={(value) => onObjectSelect?.(index, value)}
            onPatch={(patch) => onPagePatch?.(index, patch)}
          />
        )}
        {guides && !decorative && <SafeGuide {...guides} />}
        <span className="page-paper-shade" aria-hidden="true" />
      </div>
    );
  }
  const label =
    spread === 0 || visible.includes(null)
      ? spreadName(visible, spread)
      : `Pages ${visible[0]! + 1}–${(visible[1] ?? visible[0]!) + 1} of ${doc.pages.length}`;
  const current = active < 0 ? doc.cover : doc.pages[active];
  const selected =
    selection && current && !(wrapped && active < 0)
      ? selection.kind === "photo"
        ? pageFrames(current, active < 0)[Number(selection.id)]
        : (selection.kind === "text"
            ? current.textBlocks
            : current.elements
          )?.find((item) => item.id === selection.id)
      : undefined;
  const atRisk = !!(
    selected &&
    guides &&
    outsideSafeArea(selected, guides, ratio)
  );
  return (
    <div className="book-viewer">
      <div className="book-view-tools" aria-label="Book view controls">
        {!preview && (
          <Button
            color="tertiary"
            aria-pressed={singlePage}
            aria-label="Single-page view"
            onPress={() => {
              setTurn(null);
              setSinglePage((value) => !value);
              setZoom(100);
            }}
          >
            {singlePage ? "Spreads" : "Single page"}
          </Button>
        )}
        {!preview && onToggleGuides && (
          <Button
            color="tertiary"
            aria-pressed={!!guides}
            onPress={onToggleGuides}
          >
            Print guides
          </Button>
        )}
        {!preview && editable && onTrimChange && (!wrapped || active >= 0) && (
          <Button
            color="tertiary"
            aria-pressed={allowTrim}
            onPress={() => onTrimChange(!allowTrim)}
          >
            Move to trim
          </Button>
        )}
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
            go(event.key === "ArrowRight" ? 1 : -1);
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
            className={cx(
              "book-object",
              spread === 0
                ? wrapped
                  ? "overflow-hidden rounded-sm shadow-lg before:hidden"
                  : "closed-book"
                : singleLeaf
                  ? "closed-book"
                  : "open-book",
            )}
            style={
              {
                "--book-ratio": ratio,
                "--spread-ratio": spreadRatio,
                ...(spread === 0 && wrapped
                  ? { aspectRatio: spreadRatio }
                  : {}),
                width:
                  available.width > 0
                    ? (fittedWidth * zoom) / 100
                    : "min(100%, 60rem)",
              } as CSSProperties
            }
          >
            {spread === 0 ? (
              wrapped ? (
                <CoverSpread
                  cover={wrapped}
                  photos={photos}
                  renderPhoto={renderPrivateArtworkPhoto}
                  guides={!preview}
                  elements={elements}
                  overlay={
                    !preview && coverEdit
                      ? (side) => (
                          <CoverOverlay
                            cover={wrapped}
                            side={side}
                            edit={coverEdit}
                            photos={photos}
                            guides={guides}
                          />
                        )
                      : guides
                        ? (side) =>
                            side === "spine" ? null : <SafeGuide {...guides} />
                        : undefined
                  }
                />
              ) : (
                leaf(-1)
              )
            ) : singleLeaf ? (
              leaf(active)
            ) : (
              <>
                {leaf(visible[0])}
                {leaf(visible[1])}
                <span className="book-gutter" aria-hidden="true" />
              </>
            )}
            {turn && !singleLeaf && turn.from > 0 && spread > 0 && (
              <div
                key={turn.key}
                className={`turn-leaf ${turn.forward ? "turn-forward" : "turn-back"}`}
                aria-hidden="true"
                onAnimationEnd={() => setTurn(null)}
              >
                <div className="leaf-front">
                  {leaf(spreads[turn.from]?.[turn.forward ? 1 : 0], true)}
                </div>
                <div className="leaf-back">
                  {leaf(visible[turn.forward ? 0 : 1], true)}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {!preview && guides && (
        <p
          className="print-guide-note px-3 py-1 text-center text-caption-1-regular text-text-secondary"
          data-at-risk={atRisk || undefined}
          role="status"
        >
          <span>
            {estimatedGuide ? "Estimated safe area" : "Print safe area"}. Keep
            important details inside the dashed line.
          </span>
          <span data-risk-message>
            Outside the safe line. Edges may be cut in print.
          </span>
        </p>
      )}
      {textOverflow && (
        <p className="book-text-warning" role="status">
          Text is cut off on this spread. Shorten it or reduce the font size.
        </p>
      )}
      <div className="page-navigation">
        <Button
          color="tertiary"
          isDisabled={spread === 0}
          onPress={() => go(-1)}
        >
          ← Previous
        </Button>
        <span role="status" aria-live="polite">
          {singleLeaf ? `Page ${active + 1} of ${doc.pages.length}` : label}
        </span>
        <Button color="tertiary" isDisabled={atEnd} onPress={() => go(1)}>
          Next →
        </Button>
      </div>
      <nav
        ref={strip}
        className="page-strip flex shrink-0 gap-1.5 overflow-x-auto overscroll-x-contain border-t border-separator-border bg-background-primary-default px-2 py-1.5 2xl:gap-2 2xl:px-3 2xl:py-2"
        aria-label="Album spreads"
      >
        {spreads.map((pages, index) => (
          <Button
            key={index}
            data-thumbnail-spread={index}
            color="secondary"
            className={cx(
              "min-h-0! w-[4.5rem] min-w-[4.5rem] shrink-0 rounded-xl! p-1! text-caption-1-medium! xl:w-20 xl:min-w-20 2xl:w-24 2xl:min-w-24 2xl:p-1.5! [&_[data-text]]:flex! [&_[data-text]]:w-full [&_[data-text]]:flex-col! [&_[data-text]]:gap-1!",
              spread === index
                ? "border-accent-600! bg-accent-50! text-accent-700! ring-1 ring-accent-600"
                : "border-transparent! text-text-secondary! hover:border-border-button-hover! hover:bg-background-secondary-hover!",
            )}

            aria-current={spread === index ? "page" : undefined}
            aria-label={index === 0 ? "Cover" : spreadName(pages, index)}
            onPress={() => navigate(index)}
          >
            <span
              className={cx(
                "spread-thumbnail flex h-8 w-full gap-px overflow-hidden rounded-md border border-separator-border bg-background-secondary-default xl:h-9 2xl:h-11",
                `template-${doc.template}`,
              )}
              aria-hidden="true"
            >
              {pages.map((pageIndex, side) => {
                const page =
                  pageIndex === null
                    ? null
                    : pageIndex < 0
                      ? doc.cover
                      : doc.pages[pageIndex];
                return (
                  <span
                    className="thumbnail-page"
                    key={side}
                    style={{
                      position: "relative",
                      containerType: "inline-size",
                      ...(pageIndex === null
                        ? { backgroundColor: "white" }
                        : {}),
                    }}
                  >
                    {page &&
                      (loadedThumbnails.has(index) || index === spread) &&
                      (index === 0 && wrapped ? (
                        <CoverSide
                          cover={wrapped}
                          side="front"
                          elements={elements}
                        />
                      ) : (
                        <PageArtwork
                          renderPhoto={renderPrivateThumbnail}
                          page={page}
                          cover={index === 0}
                          theme={doc.template}
                          photos={photos}
                          elements={elements}
                          widthIn={widthIn}
                        />
                      ))}
                  </span>
                );
              })}
            </span>
            <span className="flex items-center justify-center gap-1">
              {spread === index && (
                <RiCheckLine className="size-3" aria-hidden />
              )}
              {index === 0 ? "Cover" : spreadName(pages, index, true)}
            </span>
          </Button>
        ))}
      </nav>
    </div>
  );
}
