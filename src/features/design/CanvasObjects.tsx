"use client";
import { useRef, useState, type PointerEvent } from "react";
import { type Frame, type PageLike } from "./layout-model";
import {
  constrainFrame,
  resizeFromCorner,
  outsideSafeArea,
  type Point,
  motionBounds,
} from "./editing-geometry";
import { PhotoPanHandle } from "./PhotoPanHandle";
import type { StudioElement } from "./document";
import { frameStyle } from "./PageArtwork";
import { ObjectContextMenu } from "./ObjectContextMenu";
import type {
  ObjectSelection,
  ObjectTarget,
  DesignActions,
} from "./object-commands";
export type { ObjectSelection } from "./object-commands";
export function ObjectHandle({
  frame,
  label,
  selected,
  onSelect,
  onCommit,
  targetSelector,
  target,
  actions,
  bounds = { x: 0, y: 0, width: 100, height: 100 },
  ratio = 1,
  onDoubleClick,
  safe,
}: {
  bounds?: Frame;
  safe?: Point;
  ratio?: number;
  onDoubleClick?: () => void;
  targetSelector?: string;
  target?: ObjectTarget;
  actions?: DesignActions;
  frame: Frame;
  label: string;
  selected: boolean;
  onSelect: () => void;
  onCommit: (frame: Frame) => void;
}) {
  const [draft, setDraft] = useState<Frame | null>(null);
  const gesture = useRef<{
    x: number;
    y: number;
    rect: DOMRect;
    frame: Frame;
    corner: Point | null;
    last: Frame;
  } | null>(null);
  const renderDraft = (next: Frame) => {
    const target = targetSelector
      ? buttonRef.current
          ?.closest<HTMLElement>("[data-page-canvas]")
          ?.querySelector<HTMLElement>(targetSelector)
      : null;
    if (target) Object.assign(target.style, frameStyle(next));
    if (safe)
      buttonRef.current
        ?.closest("[data-page-canvas]")
        ?.toggleAttribute(
          "data-unsafe-drag",
          outsideSafeArea(next, safe, ratio),
        );
    setDraft(next);
  };
  const restore = () => {
    const target = targetSelector
      ? buttonRef.current
          ?.closest<HTMLElement>("[data-page-canvas]")
          ?.querySelector<HTMLElement>(targetSelector)
      : null;
    if (target) Object.assign(target.style, frameStyle(frame));
    buttonRef.current
      ?.closest("[data-page-canvas]")
      ?.removeAttribute("data-object-dragging");
    buttonRef.current
      ?.closest("[data-page-canvas]")
      ?.removeAttribute("data-unsafe-drag");
    setDraft(null);
  };
  const buttonRef = useRef<HTMLButtonElement>(null);
  function start(
    e: PointerEvent<HTMLButtonElement>,
    corner: Point | null = null,
  ) {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget
      .closest<HTMLElement>("[data-page-canvas]")
      ?.setAttribute("data-object-dragging", "true");
    const rect = e.currentTarget
      .closest("[data-page-canvas]")!
      .getBoundingClientRect();
    gesture.current = {
      x: e.clientX,
      y: e.clientY,
      rect,
      frame,
      corner,
      last: frame,
    };
  }
  return (
    <ObjectContextMenu
      target={target || { page: 0, selection: { kind: "photo", id: "0" } }}
      actions={actions}
      onSelect={onSelect}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-pressed={selected}
        className={
          selected && target?.selection.kind === "photo"
            ? "selected-slot"
            : undefined
        }
        onClick={onSelect}
        onDoubleClick={() => {
          onDoubleClick?.();
          if (target && target.selection.kind === "text")
            actions?.run("edit", target);
        }}
        style={{
          ...frameStyle(draft || frame),
          zIndex:
            110 +
            (frame.zIndex ??
              (target?.selection.kind === "text"
                ? 30
                : target?.selection.kind === "element"
                  ? 20
                  : 10)),
          touchAction: "none",
          background: "transparent",
          padding: 0,
          border: selected ? "2px solid var(--color-accent-600)" : "0",
          borderRadius: 0,
          cursor: selected ? "move" : "pointer",
        }}
        onPointerDown={(e) => start(e)}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (!g) return;
          const dx = ((e.clientX - g.x) / g.rect.width) * 100,
            dy = ((e.clientY - g.y) / g.rect.height) * 100;
          const snap = (
            v: number,
            size: number,
            start: number,
            length: number,
          ) => {
            const anchors = [
              start,
              start + (length - size) / 2,
              start + length - size,
            ];
            return anchors.find((a) => Math.abs(v - a) < 0.75) ?? v;
          };
          if (
            Math.hypot(e.clientX - g.x, e.clientY - g.y) < 2 &&
            g.last === frame
          )
            return;
          const value = constrainFrame(
            {
              ...g.frame,
              x: snap(g.frame.x + dx, g.frame.width, bounds.x, bounds.width),
              y: snap(g.frame.y + dy, g.frame.height, bounds.y, bounds.height),
            },
            bounds,
            ratio,
          );
          g.last = value;
          renderDraft(value);
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          if (!g) return;
          gesture.current = null;
          restore();
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.releasePointerCapture(e.pointerId);
          if (JSON.stringify(g.last) !== JSON.stringify(frame))
            onCommit(g.last);
        }}
        onPointerCancel={() => {
          gesture.current = null;
          restore();
        }}
        onLostPointerCapture={() => {
          if (gesture.current) {
            gesture.current = null;
            restore();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && gesture.current) {
            e.preventDefault();
            e.stopPropagation();
            gesture.current = null;
            restore();
            return;
          }
          if (
            !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
          )
            return;
          e.preventDefault();
          const n = e.shiftKey ? 5 : 1;
          onCommit(
            constrainFrame(
              {
                ...frame,
                x:
                  frame.x +
                  (e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0),
                y:
                  frame.y +
                  (e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0),
              },
              bounds,
              ratio,
            ),
          );
        }}
      />
      {selected && (
        <div
          aria-label="Resize handles"
          className="pointer-events-none"
          style={{ ...frameStyle(draft || frame), zIndex: 230 }}
        >
          {(
            [
              { x: -1, y: -1, name: "top left" },
              { x: 1, y: -1, name: "top right" },
              { x: -1, y: 1, name: "bottom left" },
              { x: 1, y: 1, name: "bottom right" },
            ] as const
          ).map((corner) => (
            <button
              key={corner.name}
              type="button"
              aria-label={`Resize ${label.toLowerCase()}${corner.name === "bottom right" ? "" : ", " + corner.name}`}
              className="pointer-events-auto absolute grid size-5 place-items-center border-0 bg-transparent p-0 focus-visible:ring-2 focus-visible:ring-border-focus-ring"
              style={{
                touchAction: "none",
                [corner.x < 0 ? "left" : "right"]: -5,
                [corner.y < 0 ? "top" : "bottom"]: -5,
                cursor: corner.x === corner.y ? "nwse-resize" : "nesw-resize",
              }}
              onPointerDown={(event) => start(event, corner)}
              onPointerMove={(event) => {
                const g = gesture.current;
                if (!g?.corner) return;
                const dx = ((event.clientX - g.x) / g.rect.width) * 100;
                const dy = ((event.clientY - g.y) / g.rect.height) * 100;
                g.last = resizeFromCorner(
                  g.frame,
                  dx,
                  dy,
                  g.corner,
                  bounds,
                  ratio,
                  event.shiftKey || target?.selection.kind === "element",
                );
                renderDraft(g.last);
              }}
              onPointerUp={() => {
                const g = gesture.current;
                gesture.current = null;
                restore();
                if (g && JSON.stringify(g.last) !== JSON.stringify(frame))
                  onCommit(g.last);
              }}
              onLostPointerCapture={() => {
                if (gesture.current) {
                  gesture.current = null;
                  restore();
                }
              }}
              onPointerCancel={() => {
                gesture.current = null;
                restore();
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && gesture.current) {
                  event.stopPropagation();
                  gesture.current = null;
                  restore();
                  return;
                }
                const dx =
                  event.key === "ArrowLeft"
                    ? -1
                    : event.key === "ArrowRight"
                      ? 1
                      : 0;
                const dy =
                  event.key === "ArrowUp"
                    ? -1
                    : event.key === "ArrowDown"
                      ? 1
                      : 0;
                if (dx || dy) {
                  event.preventDefault();
                  onCommit(
                    resizeFromCorner(
                      frame,
                      dx,
                      dy,
                      corner,
                      bounds,
                      ratio,
                      event.shiftKey || target?.selection.kind === "element",
                    ),
                  );
                }
              }}
            >
              <span
                aria-hidden
                className="size-2 rounded-sm border border-accent-600 bg-background-primary-default"
              />
            </button>
          ))}
        </div>
      )}
    </ObjectContextMenu>
  );
}
export function ExtraObjects({
  page,
  selection,
  onSelect,
  onPatch,
  pageIndex,
  actions,
  cover = false,
  ratio = 1,
  allowTrim = false,
  cropMode = false,
  onCropMode,
  elements = [],
  safe,
}: {
  allowTrim?: boolean;
  cropMode?: boolean;
  onCropMode?: (value: boolean) => void;
  elements?: StudioElement[];
  safe?: Point;
  cover?: boolean;
  ratio?: number;
  page: PageLike;
  pageIndex: number;
  actions?: DesignActions;
  selection: ObjectSelection | null;
  onSelect: (selection: ObjectSelection) => void;
  onPatch: (patch: Partial<PageLike>) => void;
}) {
  return (
    <>
      {page.textBlocks?.map((t) => (
        <ObjectHandle
          key={t.id}
          frame={t}
          bounds={motionBounds(page, cover, false, allowTrim)}
          safe={safe}
          ratio={ratio}
          targetSelector={`[data-text-id="${t.id}"]`}
          label="Text box"
          target={{ page: pageIndex, selection: { kind: "text", id: t.id } }}
          actions={actions}
          selected={selection?.kind === "text" && selection.id === t.id}
          onSelect={() => onSelect({ kind: "text", id: t.id })}
          onCommit={(frame) =>
            onPatch({
              textBlocks: page.textBlocks!.map((v) =>
                v.id === t.id ? { ...v, ...frame } : v,
              ),
            })
          }
        />
      ))}
      {page.elements?.map((t) => {
        const source = elements.find((asset) => asset.id === t.assetId);
        const selected = selection?.kind === "element" && selection.id === t.id;
        if (selected && cropMode && source?.width && source.height) {
          return (
            <PhotoPanHandle
              key={t.id}
              frame={t}
              slot={0}
              photo={{ width: source.width, height: source.height }}
              placement={{
                assetId: t.assetId,
                ...(t.crop ?? { x: 50, y: 50, zoom: 1 }),
              }}
              imageSelector={`[data-element-id="${t.id}"] img`}
              label="Drag illustration inside frame"
              fit="contain"
              flipX={t.flipX}
              sourceViewport={t.frameCrop}
              onDone={() => onCropMode?.(false)}
              onCommit={(value) =>
                onPatch({
                  elements: page.elements?.map((item) =>
                    item.id === t.id
                      ? {
                          ...item,
                          crop: {
                            x: value.x,
                            y: value.y,
                            zoom: value.zoom ?? 1,
                          },
                        }
                      : item,
                  ),
                })
              }
            />
          );
        }
        return (
          <ObjectHandle
            key={t.id}
            frame={t}
            bounds={motionBounds(page, cover, false, allowTrim)}
            safe={safe}
            ratio={ratio}
            targetSelector={`[data-element-id="${t.id}"]`}
            label="Element"
            target={{
              page: pageIndex,
              selection: { kind: "element", id: t.id },
            }}
            actions={actions}
            selected={selected}
            onDoubleClick={() => onCropMode?.(true)}
            onSelect={() => onSelect({ kind: "element", id: t.id })}
            onCommit={(frame) =>
              onPatch({
                elements: page.elements!.map((v) =>
                  v.id === t.id ? { ...v, ...frame } : v,
                ),
              })
            }
          />
        );
      })}
    </>
  );
}
