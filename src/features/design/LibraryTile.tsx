"use client";
import { useEffect, useRef, type HTMLAttributes } from "react";
import type { LibraryItem } from "./editing-geometry";
export type LibraryPointerDrop = (
  item: LibraryItem,
  x: number,
  y: number,
  finish: boolean,
) => void;

/** Native mouse dragging; hold a tile to drag on touch without blocking library scrolling. */
export function LibraryTile({
  item,
  disabled,
  onTouchDrag,
  onStart,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  item: LibraryItem;
  disabled: boolean;
  onTouchDrag: LibraryPointerDrop;
  onStart?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef({ item, disabled, onTouchDrag, onStart });
  useEffect(() => {
    latest.current = { item, disabled, onTouchDrag, onStart };
  });
  useEffect(() => {
    const tile = ref.current;
    if (!tile) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gesture: {
      x: number;
      y: number;
      active: boolean;
      item: LibraryItem;
    } | null = null;
    const clear = () => {
      clearTimeout(timer);
      gesture = null;
      tile.removeAttribute("data-dragging");
      tile
        .closest(".book-designer")
        ?.querySelectorAll("[data-library-drop]")
        .forEach((el) => el.removeAttribute("data-library-drop"));
    };
    const start = (e: TouchEvent) => {
      clear();
      if (latest.current.disabled || e.touches.length !== 1) return;
      const touch = e.touches[0];
      gesture = {
        x: touch.clientX,
        y: touch.clientY,
        active: false,
        item: latest.current.item,
      };
      timer = setTimeout(() => {
        if (!gesture) return;
        gesture.active = true;
        tile.setAttribute("data-dragging", "true");
        latest.current.onStart?.();
      }, 300);
    };
    const move = (e: TouchEvent) => {
      if (!gesture) return;
      if (e.touches.length !== 1) {
        clear();
        return;
      }
      const touch = e.touches[0];
      if (!gesture.active) {
        if (
          Math.hypot(touch.clientX - gesture.x, touch.clientY - gesture.y) > 8
        )
          clear();
        return;
      }
      e.preventDefault();
      latest.current.onTouchDrag(
        gesture.item,
        touch.clientX,
        touch.clientY,
        false,
      );
    };
    const end = (e: TouchEvent) => {
      const current = gesture;
      if (current?.active && e.changedTouches[0]) {
        e.preventDefault();
        const touch = e.changedTouches[0];
        latest.current.onTouchDrag(
          current.item,
          touch.clientX,
          touch.clientY,
          true,
        );
      }
      clear();
    };
    tile.addEventListener("touchstart", start, { passive: true });
    tile.addEventListener("touchmove", move, { passive: false });
    tile.addEventListener("touchend", end, { passive: false });
    tile.addEventListener("touchcancel", clear);
    return () => {
      clear();
      tile.removeEventListener("touchstart", start);
      tile.removeEventListener("touchmove", move);
      tile.removeEventListener("touchend", end);
      tile.removeEventListener("touchcancel", clear);
    };
  }, []);
  return (
    <div
      {...props}
      ref={ref}
      onContextMenu={(event) => {
        if (ref.current?.hasAttribute("data-dragging")) event.preventDefault();
        props.onContextMenu?.(event);
      }}
    />
  );
}
