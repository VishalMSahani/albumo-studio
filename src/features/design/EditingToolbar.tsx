"use client";
import { useState, useEffect, useRef } from "react";
import type { ReactNode } from "react";
import {
  RiDragMoveLine,
  RiCropLine,
  RiFullscreenLine,
  RiRulerLine,
  RiScissorsCutLine,
  RiContrast2Line,
  RiLayoutGridLine,
  RiFlipHorizontalLine,
  RiStackLine,
  RiDeleteBinLine,
  RiFileCopyLine,
  RiInformationLine,
  RiLockLine,
  RiLockUnlockLine,
} from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { IconButton } from "@/components/base/buttons/icon-button";
import { Slider } from "@/components/base/slider/slider";
import { motionBounds, frameExtents } from "./editing-geometry";
import { Input } from "@/components/base/input/input";
import {
  Popover,
  PopoverTrigger,
  PopoverHeader,
} from "@/components/base/popover/popover";
import { cx } from "@/utils/cx";
import type { AlbumDocument, Placement, StudioElement } from "./document";
import { type ElementPlacement, type Frame } from "./layout-model";
import type {
  DesignActions,
  ObjectSelection,
  ObjectTarget,
} from "./object-commands";
import {
  changePageLayout,
  changePageMargin,
  selectedFrame,
  updateObjectFrame,
} from "./editing-tools";
import { FrameTrimControls } from "./FrameTrimControls";
import { LayoutGallery } from "./LayoutGallery";
const compact =
  "min-h-8! rounded-lg! px-2! py-1! text-body-2-medium! 2xl:min-h-9!";
const iconSize = "size-8 2xl:size-9";

function ToolNumber({
  label,
  value,
  min = 0,
  max = 100,
  onChange,
  disabled,
  onPreview,
  onCommit,
  step = 0.5,
}: {
  onPreview?: (value: number) => void;
  onCommit?: () => void;
  step?: number;
  label: string;
  value: number;
  min?: number;
  max?: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = useRef(onCommit);
  useEffect(() => {
    finish.current = onCommit;
  }, [onCommit]);
  useEffect(() => () => finish.current?.(), []);
  return (
    <div className="grid min-w-0 gap-1">
      <Input
        label={label}
        type="number"
        min={min}
        max={max}
        value={draft ?? String(Math.round(value * 100) / 100)}
        isDisabled={disabled}
        onChange={(raw) => {
          setDraft(raw);
          const number = Number(raw);
          if (
            raw.trim() &&
            Number.isFinite(number) &&
            number >= min &&
            number <= max
          )
            onChange(number);
        }}
        onBlur={() => {
          if (draft?.trim() && Number.isFinite(Number(draft))) {
            const next = Math.max(min, Math.min(max, Number(draft)));
            if (next !== Number(draft)) onChange(next);
          }
          setDraft(null);
        }}
      />
      <Slider
        aria-label={`${label} slider`}
        thumbLabel={`${label} slider`}
        showTooltip={false}
        minValue={min}
        maxValue={Math.max(min, max)}
        step={step}
        value={Math.max(min, Math.min(max, value))}
        isDisabled={disabled || max <= min}
        onChange={(v) => {
          setDraft(null);
          (onPreview || onChange)(v);
        }}
        onChangeEnd={() => onCommit?.()}
      />
    </div>
  );
}
export function ToolPopover({
  label,
  icon: Icon,
  children,
  disabled = false,
  className,
}: {
  className?: string;
  label: string;
  icon: typeof RiDragMoveLine;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <PopoverTrigger>
      <Button
        color="secondary"
        className={compact}
        aria-label={label}
        render={(props) => <button {...props} title={label} />}
        isDisabled={disabled}
      >
        <span className="flex items-center gap-1">
          <Icon aria-hidden className="size-4 shrink-0" />
          <span className="sr-only @min-[50rem]:not-sr-only">{label}</span>
        </span>
      </Button>
      <Popover
        aria-label={label}
        placement="bottom start"
        className={cx(
          className,
          "max-sm:fixed! max-sm:inset-x-0! max-sm:bottom-0! max-sm:top-auto! max-sm:max-h-[55dvh]! max-sm:w-full! max-sm:max-w-none! max-sm:overflow-y-auto max-sm:rounded-b-none! max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]",
        )}
      >
        <PopoverHeader title={label} />
        {children}
      </Popover>
    </PopoverTrigger>
  );
}
export function PositionTools({
  frame,
  disabled,
  onChange,
  onPreview,
  onCommit,
  bounds = { x: 0, y: 0, width: 100, height: 100 },
  ratio = 1,
}: {
  onPreview?: (patch: Partial<Frame>) => void;
  onCommit?: () => void;
  bounds?: Frame;
  ratio?: number;
  frame: Frame;
  disabled: boolean;
  onChange: (patch: Partial<Frame>) => void;
}) {
  const ext = frameExtents(frame, ratio),
    padX = (ext.width - frame.width) / 2,
    padY = (ext.height - frame.height) / 2;
  return (
    <ToolPopover label="Position" icon={RiDragMoveLine} disabled={disabled}>
      <div className="grid grid-cols-2 gap-3">
        {(["x", "y", "width", "height", "rotation"] as const).map((field) => (
          <ToolNumber
            key={field}
            label={
              field === "rotation"
                ? "Rotation (degrees)"
                : {
                    x: "X (%)",
                    y: "Y (%)",
                    width: "Width (%)",
                    height: "Height (%)",
                  }[field]
            }
            value={frame[field] ?? 0}
            min={
              field === "rotation"
                ? -180
                : field === "x"
                  ? bounds.x + padX
                  : field === "y"
                    ? bounds.y + padY
                    : 4
            }
            max={
              field === "rotation"
                ? 180
                : field === "x"
                  ? bounds.x + bounds.width - frame.width - padX
                  : field === "y"
                    ? bounds.y + bounds.height - frame.height - padY
                    : field === "width"
                      ? bounds.width
                      : bounds.height
            }
            step={field === "rotation" ? 1 : 0.5}
            disabled={disabled}
            onChange={(value) => onChange({ [field]: value })}
            onPreview={(value) => (onPreview || onChange)({ [field]: value })}
            onCommit={onCommit}
          />
        ))}
      </div>
      <div
        className="grid grid-cols-3 gap-1"
        role="group"
        aria-label="Align object to page"
      >
        {[
          { label: "Left", patch: { x: bounds.x + padX } },
          {
            label: "Centre",
            patch: { x: bounds.x + (bounds.width - frame.width) / 2 },
          },
          {
            label: "Right",
            patch: { x: bounds.x + bounds.width - frame.width - padX },
          },
          { label: "Top", patch: { y: bounds.y + padY } },
          {
            label: "Middle",
            patch: { y: bounds.y + (bounds.height - frame.height) / 2 },
          },
          {
            label: "Bottom",
            patch: { y: bounds.y + bounds.height - frame.height - padY },
          },
        ].map(({ label, patch }) => (
          <Button
            key={label}
            color="secondary"
            className={compact}
            isDisabled={disabled}
            onPress={() => onChange(patch)}
          >
            {label}
          </Button>
        ))}
      </div>
    </ToolPopover>
  );
}
function LayerTools({
  actions,
  disabled,
}: {
  actions: DesignActions;
  disabled: boolean;
}) {
  return (
    <ToolPopover label="Layers" icon={RiStackLine} disabled={disabled}>
      <Button
        color="secondary"
        isDisabled={!actions.can("forward")}
        onPress={() => actions.run("forward")}
      >
        Bring forward
      </Button>
      <Button
        color="secondary"
        isDisabled={!actions.can("backward")}
        onPress={() => actions.run("backward")}
      >
        Send backward
      </Button>
    </ToolPopover>
  );
}
function ObjectActions({ actions }: { actions: DesignActions }) {
  return (
    <div className="flex shrink-0 gap-1">
      {(
        [
          {
            action: "duplicate",
            label: "Duplicate selected object",
            title: "Duplicate (Ctrl+D)",
            icon: RiFileCopyLine,
          },
          {
            action: "info",
            label: "Selected object information",
            title: "Information",
            icon: RiInformationLine,
          },
          {
            action: "delete",
            label: "Delete selected object",
            title: "Delete",
            icon: RiDeleteBinLine,
          },
        ] as const
      ).map(({ action, label, title, icon }) => (
        <IconButton
          key={action}
          icon={icon}
          className={cx(
            iconSize,
            action !== "delete" && "hidden sm:inline-flex",
          )}
          aria-label={label}
          title={title}
          disabled={!actions.can(action)}
          onClick={() => actions.run(action)}
        />
      ))}
    </div>
  );
}
function PageTools({
  doc,
  index,
  disabled,
  onChange,
  onLayout,
  preferredSlot,
  ratio,
  onPreviewChange,
  onCommit,
}: {
  onPreviewChange: (doc: AlbumDocument) => void;
  onCommit: () => void;
  doc: AlbumDocument;
  index: number;
  disabled: boolean;
  onChange: (doc: AlbumDocument) => void;
  onLayout: () => void;
  preferredSlot?: number;
  ratio: number;
}) {
  const page = index < 0 ? doc.cover : doc.pages[index]!;
  const layout = index < 0 ? "full" : doc.pages[index]!.layout;
  const margin = page.appearance?.margin ?? 6;
  const fillPage = () => {
    onChange(changePageLayout(doc, index, "full", true, preferredSlot));
    onLayout();
  };
  return (
    <>
      <ToolPopover
        label="Page layout"
        className="sm:w-96"
        icon={RiLayoutGridLine}
        disabled={disabled}
      >
        <LayoutGallery
          current={layout}
          ratio={ratio}
          cover={index < 0}
          disabled={disabled}
          onSelect={(next) => {
            if (next.id === layout) return;
            onChange(
              changePageLayout(doc, index, next.id, false, preferredSlot),
            );
            onLayout();
          }}
        />
        <p className="text-caption-1-regular text-text-tertiary">
          Extra photos stay in your library.
        </p>
      </ToolPopover>
      <ToolPopover label="Margins" icon={RiRulerLine} disabled={disabled}>
        <ToolNumber
          key={index}
          label="Page margin (%)"
          value={margin}
          min={0}
          max={12}
          disabled={disabled}
          onChange={(value) => onChange(changePageMargin(doc, index, value))}
          onPreview={(value) =>
            onPreviewChange(changePageMargin(doc, index, value))
          }
          onCommit={onCommit}
        />
        <Button
          color="secondary"
          className={compact}
          isDisabled={disabled}
          onPress={() => onChange(changePageMargin(doc, index, 6))}
        >
          Standard margin
        </Button>
      </ToolPopover>
      <Button
        color="secondary"
        className={cx(compact, "hidden sm:inline-flex")}
        aria-label="Full-page photo"
        render={(props) => <button {...props} title="Full-page photo" />}
        isDisabled={disabled}
        onPress={fillPage}
      >
        <span className="flex items-center gap-1">
          <RiFullscreenLine
            className="size-4 shrink-0 @min-[50rem]:hidden"
            aria-hidden
          />
          <span className="sr-only @min-[50rem]:not-sr-only">
            Full-page photo
          </span>
        </span>
      </Button>
    </>
  );
}
export function EditingToolbar({
  doc,
  index,
  selection,
  disabled,
  actions,
  pageActions,
  onChange,
  onDeselect,
  onToggleLock,
  ratio = 1,
  allowTrim = false,
  onPreviewChange,
  onCommitAdjustment,
  cropMode = false,
  onCropMode,
  elements = [],
}: {
  elements?: StudioElement[] | undefined;
  pageActions?: ReactNode;
  ratio?: number;
  allowTrim?: boolean;
  onPreviewChange: (doc: AlbumDocument) => void;
  onCommitAdjustment: () => void;
  cropMode?: boolean;
  onCropMode: (value: boolean) => void;
  doc: AlbumDocument;
  index: number;
  selection: ObjectSelection | null;
  disabled: boolean;
  actions: DesignActions;
  onChange: (doc: AlbumDocument) => void;
  onDeselect: () => void;
  onToggleLock: () => void;
}) {
  const target: ObjectTarget = {
    page: index,
    selection: selection || { kind: "photo", id: "0" },
  };
  const page = index < 0 ? doc.cover : doc.pages[index]!;
  const frame = selection ? selectedFrame(doc, target) : undefined;
  const locked = !!page.locked;
  const blocked = disabled || locked;
  const photo =
    selection?.kind === "photo"
      ? index < 0
        ? doc.cover.photo
        : doc.pages[index]!.photos.find(
            (p, i) => (p.slot ?? i) === Number(selection.id),
          )
      : null;
  const element =
    selection?.kind === "element"
      ? page.elements?.find((e) => e.id === selection.id)
      : null;
  const patchElement = (patch: Partial<ElementPlacement>, live = false) => {
    if (blocked || !element) return;
    const next = {
      ...page,
      elements: page.elements?.map((e) =>
        e.id === element.id ? { ...e, ...patch } : e,
      ),
    };
    (live ? onPreviewChange : onChange)(
      index < 0
        ? { ...doc, cover: { ...doc.cover, ...next } }
        : {
            ...doc,
            pages: doc.pages.map((p, i) =>
              i === index ? { ...p, ...next } : p,
            ),
          },
    );
  };
  const patchPhoto = (patch: Partial<Placement>, live = false) => {
    if (blocked || !photo) return;
    const next = { ...photo, ...patch };
    (live ? onPreviewChange : onChange)(
      index < 0
        ? { ...doc, cover: { ...doc.cover, photo: next } }
        : {
            ...doc,
            pages: doc.pages.map((p, i) =>
              i === index
                ? {
                    ...p,
                    photos: p.photos.map((v, n) =>
                      (v.slot ?? n) === Number(selection!.id) ? next : v,
                    ),
                  }
                : p,
            ),
          },
    );
  };
  const label =
    selection?.kind === "photo"
      ? "Photo editing"
      : selection?.kind === "element"
        ? "Element editing"
        : "Page layout editing";
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="flex shrink-0 flex-wrap items-center gap-1 border-b border-separator-border bg-background-primary-default px-2 py-1.5 2xl:px-3 2xl:py-2"
    >
      {frame && (
        <PositionTools
          frame={frame}
          disabled={blocked}
          bounds={motionBounds(
            page,
            index < 0,
            selection?.kind === "photo",
            allowTrim,
          )}
          ratio={ratio}
          onChange={(patch) =>
            onChange(updateObjectFrame(doc, target, patch, ratio, allowTrim))
          }
          onPreview={(patch) =>
            onPreviewChange(
              updateObjectFrame(doc, target, patch, ratio, allowTrim),
            )
          }
          onCommit={onCommitAdjustment}
        />
      )}
      {photo && (
        <ToolPopover label="Crop" icon={RiCropLine} disabled={blocked}>
          <ToolNumber
            label="Zoom (%)"
            value={(photo.zoom || 1) * 100}
            min={100}
            max={400}
            disabled={blocked}
            onChange={(value) => patchPhoto({ zoom: value / 100 })}
            onPreview={(value) => patchPhoto({ zoom: value / 100 }, true)}
            onCommit={onCommitAdjustment}
            step={1}
          />
          <div className="grid grid-cols-2 gap-3">
            <ToolNumber
              label="Photo X (%)"
              value={photo.x}
              disabled={blocked}
              onChange={(x) => patchPhoto({ x })}
              onPreview={(x) => patchPhoto({ x }, true)}
              onCommit={onCommitAdjustment}
            />
            <ToolNumber
              label="Photo Y (%)"
              value={photo.y}
              disabled={blocked}
              onChange={(y) => patchPhoto({ y })}
              onPreview={(y) => patchPhoto({ y }, true)}
              onCommit={onCommitAdjustment}
            />
          </div>
          <Button
            color={cropMode ? "primary" : "secondary"}
            className={compact}
            isDisabled={blocked}
            aria-pressed={cropMode}
            onPress={() => onCropMode(!cropMode)}
          >
            {cropMode ? "Done repositioning" : "Drag photo"}
          </Button>
          <Button
            color="secondary"
            className={compact}
            isDisabled={blocked}
            onPress={() => patchPhoto({ x: 50, y: 50, zoom: 1 })}
          >
            Reset crop
          </Button>
        </ToolPopover>
      )}
      {element && (
        <>
          <ToolPopover
            label="Trim frame"
            icon={RiScissorsCutLine}
            disabled={blocked}
          >
            <FrameTrimControls
              key={element.id}
              element={element}
              asset={elements.find((asset) => asset.id === element.assetId)}
              ratio={ratio}
              onApply={(next) => patchElement(next)}
            />
          </ToolPopover>
          <ToolPopover
            label="Crop illustration"
            icon={RiCropLine}
            disabled={blocked}
          >
            {(["zoom", "x", "y"] as const).map((field) => {
              const crop = element.crop ?? { x: 50, y: 50, zoom: 1 };
              const zoom = field === "zoom";
              const patch = (value: number, live = false) =>
                patchElement(
                  { crop: { ...crop, [field]: zoom ? value / 100 : value } },
                  live,
                );
              return (
                <ToolNumber
                  key={field}
                  label={
                    zoom
                      ? "Illustration zoom (%)"
                      : field === "x"
                        ? "Illustration X (%)"
                        : "Illustration Y (%)"
                  }
                  value={zoom ? crop.zoom * 100 : crop[field]}
                  min={zoom ? 100 : 0}
                  max={zoom ? 400 : 100}
                  step={1}
                  disabled={blocked}
                  onChange={patch}
                  onPreview={(value) => patch(value, true)}
                  onCommit={onCommitAdjustment}
                />
              );
            })}
            <Button
              className={compact}
              color={cropMode ? "primary" : "secondary"}
              isDisabled={blocked}
              onPress={() => onCropMode(!cropMode)}
            >
              {cropMode ? "Done positioning" : "Drag illustration"}
            </Button>
            <Button
              className={compact}
              color="secondary"
              isDisabled={blocked}
              onPress={() => patchElement({ crop: undefined })}
            >
              Reset crop
            </Button>
          </ToolPopover>
          <ToolPopover
            label="Opacity"
            icon={RiContrast2Line}
            disabled={blocked}
          >
            <ToolNumber
              label="Opacity (%)"
              value={(element.opacity ?? 1) * 100}
              min={5}
              max={100}
              disabled={blocked}
              onChange={(value) => patchElement({ opacity: value / 100 })}
              onPreview={(value) =>
                patchElement({ opacity: value / 100 }, true)
              }
              onCommit={onCommitAdjustment}
              step={1}
            />
          </ToolPopover>
          <IconButton
            icon={RiFlipHorizontalLine}
            className={iconSize}
            aria-label="Flip element horizontally"
            title="Flip horizontally"
            aria-pressed={!!element.flipX}
            disabled={blocked}
            onClick={() => patchElement({ flipX: !element.flipX })}
          />
        </>
      )}
      {selection && <LayerTools actions={actions} disabled={blocked} />}
      {!element && (
        <PageTools
          doc={doc}
          ratio={ratio}
          index={index}
          disabled={blocked}
          onChange={onChange}
          onLayout={onDeselect}
          onPreviewChange={onPreviewChange}
          onCommit={onCommitAdjustment}
          preferredSlot={
            selection?.kind === "photo" ? Number(selection.id) : undefined
          }
        />
      )}
      <div className="ms-auto flex shrink-0 items-center gap-1.5">
        {pageActions}
        {selection ? (
          <ObjectActions actions={actions} />
        ) : (
          <IconButton
            icon={locked ? RiLockLine : RiLockUnlockLine}
            className={iconSize}
            aria-label={locked ? "Unlock page" : "Lock page"}
            title={locked ? "Unlock page" : "Lock page"}
            aria-pressed={locked}
            disabled={disabled}
            onClick={onToggleLock}
          />
        )}
      </div>
    </div>
  );
}

export function BackCoverCropControls({
  photo,
  disabled,
  onChange,
  onPreview,
  onCommit,
}: {
  photo: Placement;
  disabled: boolean;
  onChange: (photo: Placement) => void;
  onPreview: (photo: Placement) => void;
  onCommit: () => void;
}) {
  return (
    <ToolPopover label="Crop settings" icon={RiCropLine} disabled={disabled}>
      <ToolNumber
        label="Back photo zoom (%)"
        value={(photo.zoom ?? 1) * 100}
        min={100}
        max={400}
        step={1}
        disabled={disabled}
        onChange={(zoom) => onChange({ ...photo, zoom: zoom / 100 })}
        onPreview={(zoom) => onPreview({ ...photo, zoom: zoom / 100 })}
        onCommit={onCommit}
      />
      <div className="grid grid-cols-2 gap-2">
        {(["x", "y"] as const).map((axis) => (
          <ToolNumber
            key={axis}
            label={
              axis === "x" ? "Horizontal position (%)" : "Vertical position (%)"
            }
            value={photo[axis]}
            disabled={disabled}
            step={1}
            onChange={(value) => onChange({ ...photo, [axis]: value })}
            onPreview={(value) => onPreview({ ...photo, [axis]: value })}
            onCommit={onCommit}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          color="secondary"
          className={compact}
          isDisabled={disabled}
          onPress={() => onChange({ ...photo, x: 50, y: 50 })}
        >
          Center photo
        </Button>
        <Button
          color="secondary"
          className={compact}
          isDisabled={disabled}
          onPress={() => onChange({ ...photo, x: 50, y: 50, zoom: 1 })}
        >
          Reset crop
        </Button>
      </div>
    </ToolPopover>
  );
}
