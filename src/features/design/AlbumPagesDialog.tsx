"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiDraggable,
  RiFileCopyLine,
  RiLockLine,
  RiShuffleLine,
} from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { IconButton } from "@/components/base/buttons/icon-button";
import { usePageReorder } from "./usePageReorder";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { cx } from "@/utils/cx";
import { pageStyle } from "./page-appearance";
import { Select, SelectItem } from "@/components/base/select/select";
import { PrivatePhoto } from "../collection/PrivatePhoto";
import { PageArtwork } from "./PageArtwork";
import { pageFrames, photoAt } from "./layout-model";
import { CATALOGUE_COVERS, coverPhotos } from "./cover-model";
import {
  ARRANGEMENT_STYLES,
  copyAlbumPage,
  moveAlbumPage,
  suggestArrangement,
  shufflePhotoOrder,
  type ArrangementStyle,
} from "./album-planning";
import type {
  AlbumDocument,
  AlbumPage,
  DesignPhoto,
  StudioElement,
} from "./document";

const tileStyle =
  "relative isolate min-w-0 rounded-xl border border-border-button-default bg-background-primary-default";
const pictureHeight =
  "h-20 sm:h-28 [--preview-height:5rem] sm:[--preview-height:7rem]";

export function AlbumPagesDialog({
  mode,
  document,
  photos,
  elements,
  ratio,
  widthIn,
  active,
  editable,
  onClose,
  onJump,
  onApply,
}: {
  mode: "arrange" | "organize";
  document: AlbumDocument;
  photos: DesignPhoto[];
  elements?: StudioElement[];
  ratio: number;
  widthIn: number;
  active: number;
  editable: boolean;
  onClose: () => void;
  onJump: (index: number) => void;
  onApply: (pages: AlbumPage[], active: number) => void;
}) {
  const arrange = mode === "arrange";
  const category = CATALOGUE_COVERS.find(
    (theme) => theme.id === document.cover.wrap?.themeId,
  )?.category;
  const layoutTheme =
    category && ["India", "World"].includes(category)
      ? "travel"
      : category &&
          [
            "Wedding Stories",
            "Engagement Stories",
            "Love & Anniversaries",
          ].includes(category)
        ? "editorial"
        : category &&
            ["Birthday Stories", "Graduation & Milestones"].includes(category)
          ? "celebration"
          : document.template;
  const [style, setStyle] = useState<ArrangementStyle>("Balanced");
  const [selectedId, setSelectedId] = useState(
    document.pages[Math.max(0, active)]?.id,
  );
  const [targetId, setTargetId] = useState<string | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [photoOrder, setPhotoOrder] = useState<string[]>([]);
  const [loadedPages, setLoadedPages] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLUListElement>(null);
  const plan = useMemo(() => {
    if (!arrange) return null;
    const ranks = new Map(photoOrder.map((id, index) => [id, index]));
    const ordered = photoOrder.length
      ? [...photos].sort(
          (a, b) =>
            (ranks.get(a.id) ?? photos.length) -
            (ranks.get(b.id) ?? photos.length),
        )
      : photos;
    return suggestArrangement(
      document.pages,
      ordered,
      ratio,
      layoutTheme,
      style,
      coverPhotos(document.cover).map((photo) => photo.assetId),
    );
  }, [arrange, document, photos, ratio, layoutTheme, style, photoOrder]);
  const pages = plan?.pages ?? document.pages;
  const selected = pages.findIndex((page) => page.id === selectedId);
  const destination = pages.findIndex((page) => page.id === targetId);
  const adjacent = (step: number) => {
    for (
      let index = selected + step;
      index >= 0 && index < pages.length;
      index += step
    ) {
      if (!pages[index].locked) return index;
    }
    return -1;
  };
  function selectPage(index: number) {
    setSelectedId(pages[index].id);
    setTargetId(null);
    setCopyOpen(false);
  }
  function move(from: number, to: number) {
    if (!editable) return;
    const next = moveAlbumPage(pages, from, to);
    if (!next) return;
    selectPage(from);
    onApply(next, to);
    setAnnouncement(`Page ${from + 1} moved to position ${to + 1}.`);
  }
  const startReorder = usePageReorder(scroller, !arrange && editable, move);
  const pageCount = pages.length;
  useEffect(() => {
    const list = grid.current;
    const root = scroller.current;
    if (!root || !list) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setLoadedPages((current) => {
          const next = new Set(current);
          for (const entry of entries) {
            const id = (entry.target as HTMLElement).dataset.pageTile!;
            if (entry.isIntersecting) next.add(id);
          }
          return next.size === current.size ? current : next;
        });
      },
      { root, rootMargin: "80px 0px" },
    );
    list
      .querySelectorAll("[data-page-tile]")
      .forEach((tile) => observer.observe(tile));
    return () => observer.disconnect();
  }, [pageCount]);
  useEffect(() => {
    if (!arrange && selected >= 0) {
      grid.current
        ?.querySelector(`[data-page-index="${selected}"]`)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [arrange, selected]);

  const canCopy =
    editable &&
    selected >= 0 &&
    pages.some((page, index) => !page.locked && index !== selected);
  const earlier = editable ? adjacent(-1) : -1;
  const later = editable ? adjacent(1) : -1;
  const movableSelection = selected >= 0 && !pages[selected].locked;
  function copyPage() {
    if (!canCopy) return;
    const next = copyAlbumPage(pages, selected, destination);
    if (!next) return;
    selectPage(destination);
    onApply(next, destination);
    setAnnouncement(`Page ${selected + 1} copied to page ${destination + 1}.`);
  }
  function shuffle() {
    if (!plan) return;
    const ids = plan.pages
      .filter((page) => !page.locked)
      .flatMap((page) => page.photos.map((photo) => photo.assetId));
    setPhotoOrder(shufflePhotoOrder(ids));
    setAnnouncement("Arrangement shuffled.");
  }

  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="2xl"
      overlayClassName="p-2 sm:p-5"
      className="gap-1.5 py-3 sm:gap-2 sm:py-4"
    >
      <ModalHeader
        title={arrange ? "Suggested arrangements" : "Organize pages"}
        className="px-3 sm:px-5"
      />
      {arrange ? (
        <div className="grid shrink-0 gap-2 px-3 sm:px-5">
          <div
            className="flex flex-wrap items-center gap-1.5"
            aria-label="Arrangement style"
            role="group"
          >
            {ARRANGEMENT_STYLES.map((name) => (
              <Button
                key={name}
                color={style === name ? "primary" : "secondary"}
                className="min-h-9! px-3!"
                aria-pressed={style === name}
                onPress={() => {
                  setStyle(name);
                  setPhotoOrder([]);
                  setAnnouncement("");
                }}
              >
                {name}
              </Button>
            ))}
            <Button
              color="tertiary"
              className="ms-auto min-h-9! px-2! [&_[data-text]]:inline-flex [&_[data-text]]:items-center [&_[data-text]]:gap-1.5"
              isDisabled={!plan || plan.photoCount < 2 || !editable}
              onPress={shuffle}
            >
              <RiShuffleLine className="size-4" aria-hidden />
              Shuffle
            </Button>
          </div>
          <p
            className="text-caption-1-regular text-text-secondary"
            role="status"
          >
            {plan
              ? `${plan.photoCount} photos across ${plan.pageCount} unlocked pages`
              : pages.every((page) => page.locked)
                ? "Unlock a page to arrange it."
                : "Add more photos to arrange every unlocked page."}
          </p>
        </div>
      ) : (
        <p className="shrink-0 px-3 text-caption-1-regular text-text-secondary sm:px-5">
          {pageCount} pages{editable ? " · Drag to reorder" : ""}
        </p>
      )}
      <ModalBody scrollRef={scroller} className="px-3 py-2 sm:px-5">
        <ul
          onPointerDownCapture={startReorder}
          ref={grid}
          aria-label={arrange ? "Arrangement preview" : "Album pages"}
          className="grid grid-cols-[repeat(auto-fill,minmax(4.1rem,1fr))] gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))] sm:gap-2.5"
        >
          {pages.map((page, index) => {
            const empty = pageFrames(page).filter(
              (_, slot) => !photoAt(page.photos, slot),
            ).length;
            const label = `Page ${index + 1}${page.locked ? " · Locked" : ""}${empty ? ` · ${empty} empty ${empty === 1 ? "frame" : "frames"}` : ""}`;
            const isSelected = !arrange && page.id === selectedId;
            const movable = !arrange && editable && !page.locked;
            const artwork = (
              <>
                <span
                  aria-hidden
                  className={cx(
                    "grid w-full place-items-center",
                    pictureHeight,
                  )}
                >
                  <span
                    className={cx(
                      "relative block overflow-hidden rounded-md border border-separator-border bg-background-full",
                      `template-${document.template}`,
                    )}
                    style={{
                      ...pageStyle(
                        page.appearance,
                        false,
                        !!page.caption,
                        widthIn,
                      ),
                      width: `min(100%, calc(var(--preview-height) * ${ratio}))`,
                      aspectRatio: ratio,
                      containerType: "inline-size",
                    }}
                  >
                    {loadedPages.has(page.id) && (
                      <PageArtwork
                        page={page}
                        theme={document.template}
                        photos={photos}
                        elements={elements}
                        widthIn={widthIn}
                        renderPhoto={(props) => (
                          <PrivatePhoto
                            {...props}
                            src={String(props.src ?? "")}
                            rendition="thumbnail"
                            alt=""
                            loading="lazy"
                            draggable={false}
                          />
                        )}
                      />
                    )}
                  </span>
                </span>
                <span className="flex min-h-4 items-center justify-center gap-1 text-caption-1-medium">
                  <span>{index + 1}</span>
                  {page.locked && <RiLockLine className="size-3" aria-hidden />}
                  {empty > 0 && (
                    <span className="truncate text-text-tertiary">
                      · {empty} empty
                    </span>
                  )}
                </span>
              </>
            );
            return (
              <li
                key={page.id}
                data-page-tile={page.id}
                data-page-index={index}
                data-movable={movable}
                className={cx(
                  tileStyle,
                  "select-none data-[dragging]:pointer-events-none data-[dragging]:z-10 data-[dragging]:shadow-lg data-[drop-target]:border-accent-600 data-[drop-target]:bg-accent-50 data-[drop-target]:ring-2 data-[drop-target]:ring-accent-600",
                  isSelected &&
                    "border-accent-600 bg-accent-50 ring-1 ring-accent-600",
                )}
              >
                {arrange ? (
                  <div
                    aria-label={label}
                    className="grid gap-1 px-1 py-1 text-text-secondary sm:p-1.5"
                  >
                    {artwork}
                  </div>
                ) : (
                  <Button
                    color="tertiary"
                    aria-label={label}
                    aria-pressed={isSelected}
                    className={cx(
                      "min-h-0! w-full rounded-xl! px-1! py-1! sm:p-1.5! [&_[data-text]]:grid [&_[data-text]]:w-full [&_[data-text]]:gap-1 [&_[data-text]]:whitespace-normal",
                      movable && "pointer-fine:cursor-grab",
                    )}
                    onPress={() => selectPage(index)}
                    onDoubleClick={() => onJump(index)}
                  >
                    {artwork}
                  </Button>
                )}
                {movable && (
                  <span
                    data-page-drag-handle
                    aria-hidden
                    className="absolute end-1 top-1 z-10 grid size-7 touch-none cursor-grab place-items-center rounded-md bg-background-primary-default/95 text-foreground-icon-secondary shadow-xs sm:size-6"
                  >
                    <RiDraggable className="size-4" />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </ModalBody>
      <p className="sr-only" role="status">
        {announcement}
      </p>
      {copyOpen && canCopy && (
        <div className="flex shrink-0 flex-wrap items-end gap-2 border-t border-separator-border px-3 pt-2 sm:px-5">
          <Select
            label="Copy page into"
            className="min-w-32 flex-1"
            placeholder="Choose a page"
            selectedKey={targetId}
            onSelectionChange={(key) =>
              setTargetId(key === null ? null : String(key))
            }
          >
            {pages.map((page, index) =>
              page.locked || index === selected ? null : (
                <SelectItem
                  key={page.id}
                  id={page.id}
                  textValue={`Page ${index + 1}`}
                >
                  {`Page ${index + 1}`}
                </SelectItem>
              ),
            )}
          </Select>
          <Button
            color="secondary"
            isDisabled={destination < 0}
            onPress={copyPage}
          >
            Replace with copy
          </Button>
        </div>
      )}
      <ModalFooter className="mt-0 flex-row flex-wrap items-center justify-between gap-1.5 border-t border-separator-border px-3 pt-2 sm:justify-between sm:px-5">
        {arrange ? (
          <>
            <span className="text-caption-1-regular text-text-secondary">
              {pageCount} pages
            </span>
            <Button
              color="primary"
              isDisabled={!plan || !editable}
              onPress={() => {
                if (plan) onApply(plan.pages, active);
                onClose();
              }}
            >
              Apply arrangement
            </Button>
          </>
        ) : (
          <>
            <div
              className="flex flex-wrap items-center gap-1.5"
              aria-label="Selected page actions"
              role="group"
            >
              {selected >= 0 && (
                <span className="me-0.5 text-caption-1-medium text-text-secondary">
                  Page {selected + 1}
                </span>
              )}
              {movableSelection && editable && (
                <>
                  <IconButton
                    icon={RiArrowLeftSLine}
                    aria-label="Move earlier"
                    title="Move earlier"
                    disabled={earlier < 0}
                    onClick={() => move(selected, earlier)}
                  />
                  <IconButton
                    icon={RiArrowRightSLine}
                    aria-label="Move later"
                    title="Move later"
                    disabled={later < 0}
                    onClick={() => move(selected, later)}
                  />
                </>
              )}
              {canCopy && (
                <IconButton
                  icon={RiFileCopyLine}
                  aria-label="Copy page"
                  title="Copy page"
                  aria-expanded={copyOpen}
                  onClick={() => {
                    setTargetId(null);
                    setCopyOpen(!copyOpen);
                  }}
                />
              )}
            </div>
            <Button
              color="primary"
              isDisabled={selected < 0}
              onPress={() => onJump(selected)}
            >
              Open page
            </Button>
          </>
        )}
      </ModalFooter>
    </Modal>
  );
}
