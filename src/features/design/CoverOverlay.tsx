"use client";

import { useRef, useState, type DragEvent } from "react";
import { Input as AriaInput, TextField } from "react-aria-components";
import {
  RiCropLine,
  RiDeleteBinLine,
  RiEditLine,
  RiImageAddLine,
  RiPaletteLine,
} from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/base/context-menu/context-menu";
import { cx } from "@/utils/cx";
import {
  backCoverFrames,
  backCoverPhoto,
  coverFrameStyle,
  FRONT_COVER_AREAS,
  COVER_TEXT_LABELS,
  type CoverTextField,
  type CoverWrap,
} from "./cover-model";
import type { AlbumDocument, DesignPhoto, Placement } from "./document";
import type { LibraryItem, Point } from "./editing-geometry";
import { PhotoPanHandle } from "./PhotoPanHandle";

export function SafeGuide({ x, y }: { x: number; y: number }) {
  return (
    <div
      data-safe-guide
      aria-hidden
      className="pointer-events-none absolute z-[64] border border-dashed border-border-focus-ring shadow-[0_0_0_1px_var(--color-background-primary-default)] print:hidden"
      style={{ inset: `${y}% ${x}%` }}
    />
  );
}

function CoverText({
  field,
  value,
  maxLength,
  style,
  edit,
  onChange,
}: {
  field: CoverTextField;
  edit: CoverEdit;
  value: string;
  maxLength: number;
  style: React.CSSProperties;
  onChange: (value: string) => void;
}) {
  const name = COVER_TEXT_LABELS[field];
  const selected = edit.textField === field;
  const [draft, setDraft] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setDraft(null);
    edit.onFinishText(field);
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  };
  const finish = (restoreFocus = false) => {
    if (draft !== null && draft !== value) onChange(draft.trim());
    if (restoreFocus) close();
    else {
      setDraft(null);
      edit.onFinishText(field);
    }
  };
  if (edit.editingText === field)
    return (
      <TextField
        aria-label={name}
        data-inline-field={name}
        value={draft ?? value}
        onChange={setDraft}
        style={
          name === "Spine text"
            ? {
                position: "absolute",
                top: "38%",
                width: "clamp(100px, 22vw, 220px)",
                left: "50%",
                transform: "translateX(-50%)",
              }
            : style
        }
        className="z-[67]"
      >
        <AriaInput
          autoFocus
          maxLength={maxLength}
          className="size-full rounded-sm border border-accent-600 bg-background-primary-default px-1 text-center text-body-2-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
          onFocus={(event) => event.currentTarget.select()}
          onBlur={() => finish()}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              finish(true);
            }
            if (event.key === "Escape") {
              event.preventDefault();
              close();
            }
          }}
        />
      </TextField>
    );
  return (
    <ContextMenuTrigger>
      <Button
        color="tertiary"
        ref={trigger}
        aria-label={`Edit ${name.toLowerCase()}`}
        aria-pressed={selected}
        render={(props) => (
          <button
            {...props}
            title={`Double-click to edit ${name.toLowerCase()}`}
          />
        )}
        style={style}
        className={cx(
          "z-[65] min-h-0! min-w-0! cursor-text rounded-sm! border border-dashed border-border-focus-ring/70! bg-transparent! p-0! hover:ring-2 hover:ring-border-focus-ring",
          selected && "border-solid! border-accent-600! ring-1 ring-accent-600",
          value || field === "spine"
            ? "[&_[data-text]]:sr-only"
            : "[&_[data-text]]:rounded-sm [&_[data-text]]:bg-background-primary-default/90 [&_[data-text]]:px-1 [&_[data-text]]:text-caption-1-regular [&_[data-text]]:text-text-secondary",
        )}
        onDoubleClick={() => edit.onEditText(field)}
        onPress={(event) => {
          if (event.pointerType === "keyboard") edit.onEditText(field);
          else edit.onSelectText(field);
        }}
      >
        {name}
      </Button>
      <ContextMenu
        aria-label={`${name} actions`}
        onAction={() => edit.onEditText(field)}
      >
        <ContextMenuItem id="edit" icon={RiEditLine}>
          Edit {name.toLowerCase()}
        </ContextMenuItem>
      </ContextMenu>
    </ContextMenuTrigger>
  );
}

type WrappedCover = AlbumDocument["cover"] & { wrap: CoverWrap };
export type CoverEdit = {
  slot: number;
  crop: boolean;
  textField: CoverTextField | null;
  editingText: CoverTextField | null;
  onSelectText: (field: CoverTextField | null) => void;
  onEditText: (field: CoverTextField) => void;
  onFinishText: (field: CoverTextField) => void;
  onSelect: (slot: number, openLibrary?: boolean) => void;
  onCrop: (enabled: boolean) => void;
  onPhoto: (value: Placement | null, slot: number) => void;
  onChange: (cover: AlbumDocument["cover"]) => void;
  onElements: () => void;
  onDrop: (item: LibraryItem, index: number, point: Point) => void;
};
export const COVER_BACK_TARGET = -2;
export const COVER_ICON_TARGET = -3;

export function CoverOverlay({
  cover,
  side,
  edit,
  photos,
  guides,
}: {
  cover: WrappedCover;
  side: "front" | "spine" | "back";
  edit: CoverEdit;
  photos: DesignPhoto[];
  guides?: { x: number; y: number };
}) {
  const { wrap } = cover;
  const patch = (changes: Partial<CoverWrap>) =>
    edit.onChange({ ...cover, wrap: { ...wrap, ...changes } });
  const drop = (event: DragEvent<HTMLDivElement>) => {
    if (side === "spine") return;
    const isBack = side === "back";
    const type = isBack ? "photo" : "element";
    const item = event.dataTransfer.getData(`application/albumo-${type}`);
    if (!item) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    edit.onDrop(
      { kind: type, id: item },
      isBack ? COVER_BACK_TARGET : COVER_ICON_TARGET,
      {
        x: ((event.clientX - box.left) / box.width) * 100,
        y: ((event.clientY - box.top) / box.height) * 100,
      },
    );
  };
  return (
    <div className="pointer-events-none absolute inset-0 z-[62] [&_button]:pointer-events-auto [&_input]:pointer-events-auto">
      {guides && side !== "spine" && <SafeGuide {...guides} />}
      {side === "front" && (
        <>
          <CoverText
            field="title"
            edit={edit}
            value={cover.title}
            maxLength={120}
            style={coverFrameStyle(FRONT_COVER_AREAS.title)}
            onChange={(title) => edit.onChange({ ...cover, title })}
          />
          <CoverText
            field="subtitle"
            edit={edit}
            value={wrap.subtitle}
            maxLength={56}
            style={coverFrameStyle(FRONT_COVER_AREAS.subtitle)}
            onChange={(subtitle) => patch({ subtitle })}
          />
          <div
            className="pointer-events-auto z-[65]"
            style={coverFrameStyle(FRONT_COVER_AREAS.icon)}
            data-page-canvas
            data-page-index={COVER_ICON_TARGET}
            data-drop-enabled="true"
            onDragOver={(event) => {
              if (
                event.dataTransfer.types.includes("application/albumo-element")
              )
                event.preventDefault();
            }}
            onDrop={drop}
          >
            <ContextMenuTrigger>
              <Button
                color="tertiary"
                aria-label="Replace front cover illustration"
                className="size-full min-h-0! rounded-none! bg-transparent! p-0! hover:ring-2 hover:ring-inset hover:ring-border-focus-ring [&_[data-text]]:sr-only"
                onDoubleClick={edit.onElements}
                onKeyDown={(event) => {
                  if (event.key === "Delete" || event.key === "Backspace") {
                    event.preventDefault();
                    patch({ icon: "none", frontElementId: undefined });
                  }
                }}
                onPress={(event) => {
                  if (event.pointerType !== "mouse") edit.onElements();
                }}
              >
                Replace illustration
              </Button>
              <ContextMenu
                aria-label="Front cover illustration actions"
                onAction={(key) => {
                  if (key === "replace") edit.onElements();
                  else patch({ icon: "none", frontElementId: undefined });
                }}
              >
                <ContextMenuItem id="replace" icon={RiPaletteLine}>
                  Replace from Elements
                </ContextMenuItem>
                <ContextMenuItem
                  id="delete"
                  icon={RiDeleteBinLine}
                  variant="danger"
                >
                  Remove illustration
                </ContextMenuItem>
              </ContextMenu>
            </ContextMenuTrigger>
          </div>
        </>
      )}
      {side === "spine" && (
        <CoverText
          field="spine"
          edit={edit}
          value={wrap.spine}
          maxLength={64}
          style={{ position: "absolute", inset: "8% 0" }}
          onChange={(spine) => patch({ spine })}
        />
      )}
      {side === "back" && (
        <div
          className="pointer-events-auto absolute inset-0"
          data-page-canvas
          data-page-index={COVER_BACK_TARGET}
          data-drop-enabled="true"
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("application/albumo-photo"))
              event.preventDefault();
          }}
          onDrop={drop}
        >
          {backCoverFrames(wrap).map((frame, slot) => {
            const placement = backCoverPhoto(cover, slot);
            const photo = photos.find((item) => item.id === placement?.assetId);
            const selected = edit.slot === slot;
            if (selected && edit.crop && placement && photo)
              return (
                <PhotoPanHandle
                  key={slot}
                  frame={frame}
                  slot={slot}
                  photo={photo}
                  placement={placement}
                  onCommit={(value) => edit.onPhoto(value, slot)}
                  onDone={() => edit.onCrop(false)}
                  canvasSelector="[data-cover-panel=back]"
                />
              );
            return (
              <ContextMenuTrigger key={slot}>
                <Button
                  color="tertiary"
                  aria-label={`Back cover photo ${slot + 1}`}
                  aria-pressed={selected}
                  style={coverFrameStyle(frame)}
                  className={cx(
                    "z-[65] min-h-0! rounded-sm! border border-dashed bg-transparent! p-0! hover:ring-2 hover:ring-border-focus-ring",
                    selected && "border-accent-600! ring-1 ring-accent-600",
                  )}
                  onPress={(event) =>
                    edit.onSelect(
                      slot,
                      event.pointerType !== "mouse" || !placement,
                    )
                  }
                  onDoubleClick={() => {
                    if (placement) {
                      edit.onSelect(slot);
                      edit.onCrop(true);
                    } else edit.onSelect(slot, true);
                  }}
                >
                  {!placement &&
                    (wrap.backLayout ? (
                      <RiImageAddLine aria-hidden className="size-5" />
                    ) : (
                      <span className="sr-only">Choose photos</span>
                    ))}
                </Button>
                <ContextMenu
                  aria-label={`Back cover photo ${slot + 1} actions`}
                  onAction={(key) => {
                    if (key === "replace") edit.onSelect(slot, true);
                    if (key === "crop") {
                      edit.onSelect(slot);
                      edit.onCrop(true);
                    }
                    if (key === "delete") edit.onPhoto(null, slot);
                  }}
                >
                  <ContextMenuItem id="replace" icon={RiImageAddLine}>
                    Choose from Photos
                  </ContextMenuItem>
                  <ContextMenuItem
                    id="crop"
                    icon={RiCropLine}
                    isDisabled={!placement}
                  >
                    Crop photo
                  </ContextMenuItem>
                  <ContextMenuItem
                    id="delete"
                    icon={RiDeleteBinLine}
                    isDisabled={!placement}
                    variant="danger"
                  >
                    Remove photo
                  </ContextMenuItem>
                </ContextMenu>
              </ContextMenuTrigger>
            );
          })}
        </div>
      )}
    </div>
  );
}
