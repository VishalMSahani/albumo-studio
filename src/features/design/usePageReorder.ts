import { useEffect, useRef, type PointerEvent, type RefObject } from "react";

const PAGE = "[data-page-tile]";
const EDGE = 42;

type Gesture = {
  pointerId: number;
  tile: HTMLElement;
  grid: HTMLElement;
  scroller: HTMLElement;
  from: number;
  startX: number;
  startY: number;
  scrollTop: number;
  x: number;
  y: number;
  frame: number | null;
  target: HTMLElement | null;
};

function dropTarget({ grid, x, y, tile, scroller }: Gesture) {
  const bounds = scroller.getBoundingClientRect();
  if (y < bounds.top || y > bounds.bottom) return null;

  for (const element of grid.ownerDocument.elementsFromPoint(x, y)) {
    const target = element.closest<HTMLElement>(PAGE);
    if (
      target &&
      target !== tile &&
      grid.contains(target) &&
      target.dataset.movable === "true"
    )
      return target;
  }
  return null;
}

function track(drag: Gesture) {
  const bounds = drag.scroller.getBoundingClientRect();
  if (drag.x >= bounds.left && drag.x <= bounds.right) {
    if (drag.y > bounds.bottom - EDGE)
      drag.scroller.scrollTop += Math.min(
        18,
        (drag.y - bounds.bottom + EDGE) / 3,
      );
    else if (drag.y < bounds.top + EDGE)
      drag.scroller.scrollTop -= Math.min(18, (bounds.top + EDGE - drag.y) / 3);
  }
  drag.tile.style.translate = `${drag.x - drag.startX}px ${drag.y - drag.startY + drag.scroller.scrollTop - drag.scrollTop}px`;
  const target = dropTarget(drag);
  if (target !== drag.target) {
    drag.target?.removeAttribute("data-drop-target");
    target?.setAttribute("data-drop-target", "");
    drag.target = target;
  }
  drag.frame = requestAnimationFrame(() => track(drag));
}

function clear(drag: Gesture) {
  if (drag.frame !== null) cancelAnimationFrame(drag.frame);
  drag.tile.style.removeProperty("translate");
  drag.tile.removeAttribute("data-dragging");
  drag.target?.removeAttribute("data-drop-target");
}

export function usePageReorder(
  scrollRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  move: (from: number, to: number) => void,
) {
  const reset = useRef<(() => void) | null>(null);
  useEffect(() => () => reset.current?.(), []);

  return (event: PointerEvent<HTMLUListElement>) => {
    if (!enabled || event.button !== 0 || !event.isPrimary || reset.current)
      return;
    const scroller = scrollRef.current;
    const origin = event.target;
    if (!(origin instanceof Element) || !scroller) return;
    const tile = origin.closest<HTMLElement>(PAGE);
    if (!tile || tile.dataset.movable !== "true") return;
    if (
      event.pointerType !== "mouse" &&
      !origin.closest("[data-page-drag-handle]")
    )
      return;

    const drag: Gesture = {
      pointerId: event.pointerId,
      tile,
      grid: event.currentTarget,
      scroller,
      from: Number(tile.dataset.pageIndex),
      scrollTop: scroller.scrollTop,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      frame: null,
      target: null,
    };
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };

    function stop() {
      listeners.abort();
      clear(drag);
      reset.current = null;
    }
    reset.current = stop;

    // Track at window capture so the page button's press handling cannot swallow a drag.
    window.addEventListener(
      "pointermove",
      (next) => {
        if (drag.pointerId !== next.pointerId) return;
        drag.x = next.clientX;
        drag.y = next.clientY;
        if (
          drag.frame !== null ||
          Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 6
        )
          return;
        drag.grid.setPointerCapture(next.pointerId);
        drag.tile.setAttribute("data-dragging", "");
        track(drag);
      },
      options,
    );
    window.addEventListener(
      "pointerup",
      (next) => {
        if (drag.pointerId !== next.pointerId) return;
        drag.x = next.clientX;
        drag.y = next.clientY;
        const target = drag.frame !== null ? dropTarget(drag) : null;
        stop();
        if (target) move(drag.from, Number(target.dataset.pageIndex));
      },
      options,
    );
    window.addEventListener(
      "pointercancel",
      (next) => {
        if (drag.pointerId === next.pointerId) stop();
      },
      options,
    );
    window.addEventListener(
      "keydown",
      (next) => {
        if (next.key !== "Escape" || drag.frame === null) return;
        next.preventDefault();
        next.stopPropagation();
        stop();
      },
      options,
    );
    window.addEventListener("blur", stop, { signal: listeners.signal });
  };
}
