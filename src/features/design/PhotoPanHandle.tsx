"use client";
import { useRef } from "react";
import type { Frame } from "./layout-model";
import type { Placement } from "./document";
import { frameStyle } from "./PageArtwork";
import { panPhoto } from "./editing-geometry";
export function PhotoPanHandle({
  frame,
  photo,
  placement,
  slot,
  onCommit,
  onDone,
  canvasSelector = "[data-page-canvas]",
  imageSelector = `[data-photo-frame="${slot}"] img`,
  label = "Drag photo inside frame",
  fit = "cover",
  flipX = false,
  sourceViewport,
}: {
  frame: Frame;
  photo: { width: number; height: number };
  placement: Placement;
  slot: number;
  onCommit: (placement: Placement) => void;
  onDone: () => void;
  canvasSelector?: string;
  imageSelector?: string;
  label?: string;
  fit?: "cover" | "contain";
  flipX?: boolean;
  sourceViewport?: { width: number; height: number } | undefined;
}) {
  const gesture = useRef<{
    x: number;
    y: number;
    last: Placement;
    width: number;
    height: number;
  } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const image = () =>
    button.current
      ?.closest(canvasSelector)
      ?.querySelector<HTMLImageElement>(imageSelector);
  const show = (value: Placement) => {
    const img = image();
    if (img) {
      img.style.objectPosition = `${value.x}% ${value.y}%`;
      img.style.transformOrigin = `${value.x}% ${value.y}%`;
    }
  };
  const finish = (commit: boolean) => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    show(placement);
    if (commit && g && (g.last.x !== placement.x || g.last.y !== placement.y))
      onCommit(g.last);
  };
  return (
    <button
      ref={button}
      type="button"
      aria-label={label}
      title="Drag to reposition. Escape to finish."
      style={{
        ...frameStyle(frame),
        zIndex: 235,
        touchAction: "none",
        background: "transparent",
        border: "2px dashed var(--color-accent-600)",
        cursor: "grab",
        padding: 0,
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const rect = e.currentTarget
          .closest(canvasSelector)!
          .getBoundingClientRect();
        gesture.current = {
          x: e.clientX,
          y: e.clientY,
          last: placement,
          width: (rect.width * frame.width) / (sourceViewport?.width ?? 100),
          height: (rect.height * frame.height) / (sourceViewport?.height ?? 100),
        };
      }}
      onPointerMove={(e) => {
        const g = gesture.current;
        if (!g) return;
        g.last = {
          ...placement,
          ...panPhoto(
            placement,
            e.clientX - g.x,
            e.clientY - g.y,
            { width: g.width, height: g.height, rotation: frame.rotation },
            { ...photo, zoom: placement.zoom, fit, flipX },
          ),
        };
        show(g.last);
      }}
      onPointerUp={(e) => {
        finish(true);
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => finish(false)}
      onLostPointerCapture={() => finish(false)}
      onDoubleClick={onDone}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          finish(false);
          onDone();
          return;
        }
        if (
          !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
        )
          return;
        e.preventDefault();
        const n = e.shiftKey ? 5 : 1;
        onCommit({
          ...placement,
          x: Math.max(
            0,
            Math.min(
              100,
              placement.x +
                (e.key === "ArrowLeft" ? n : e.key === "ArrowRight" ? -n : 0),
            ),
          ),
          y: Math.max(
            0,
            Math.min(
              100,
              placement.y +
                (e.key === "ArrowUp" ? n : e.key === "ArrowDown" ? -n : 0),
            ),
          ),
        });
      }}
    />
  );
}
