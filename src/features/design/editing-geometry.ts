import { pageFrames, type Frame, type PageLike } from "./layout-model";
export type Point = { x: number; y: number };
export type LibraryItem = { kind: "photo" | "element"; id: string };
export const TRIM_BOUNDS: Frame = { x: 0, y: 0, width: 100, height: 100 };
export function outsideSafeArea(frame: Frame, safe: Point, ratio: number) {
  const ext = frameExtents(frame, ratio);
  const left = frame.x + (frame.width - ext.width) / 2;
  const top = frame.y + (frame.height - ext.height) / 2;
  return (
    left < safe.x - 0.1 ||
    top < safe.y - 0.1 ||
    left + ext.width > 100 - safe.x + 0.1 ||
    top + ext.height > 100 - safe.y + 0.1
  );
}
export function motionBounds(
  page: PageLike,
  cover = false,
  photo = false,
  allowTrim = false,
): Frame {
  if (allowTrim) return TRIM_BOUNDS;
  if (photo)
    return pageFrames(
      { ...page, frames: undefined, layout: "full" },
      cover,
    )[0]!;
  const margin = Math.max(0, Math.min(12, page.appearance?.margin ?? 6));
  return {
    x: margin,
    y: margin,
    width: 100 - 2 * margin,
    height: 100 - 2 * margin,
  };
}
export function frameExtents(frame: Frame, ratio = 1) {
  const r = ((frame.rotation ?? 0) * Math.PI) / 180,
    c = Math.abs(Math.cos(r)),
    s = Math.abs(Math.sin(r));
  return {
    width: Math.max(frame.width, c * frame.width + (s * frame.height) / ratio),
    height: Math.max(frame.height, s * frame.width * ratio + c * frame.height),
  };
}
export function constrainFrame(frame: Frame, bounds: Frame, ratio = 1): Frame {
  let next = {
    ...frame,
    width: Math.max(4, Math.min(bounds.width, frame.width)),
    height: Math.max(4, Math.min(bounds.height, frame.height)),
    rotation: Math.max(-180, Math.min(180, frame.rotation ?? 0)),
  };
  const extent = frameExtents(next, ratio),
    scale = Math.min(
      1,
      bounds.width / extent.width,
      bounds.height / extent.height,
    );
  next = { ...next, width: next.width * scale, height: next.height * scale };
  const size = frameExtents(next, ratio),
    padX = (size.width - next.width) / 2,
    padY = (size.height - next.height) / 2;
  return {
    ...next,
    x: Math.max(
      bounds.x + padX,
      Math.min(bounds.x + bounds.width - next.width - padX, next.x),
    ),
    y: Math.max(
      bounds.y + padY,
      Math.min(bounds.y + bounds.height - next.height - padY, next.y),
    ),
  };
}
export function resizeFrameWithin(
  frame: Frame,
  width: number,
  height: number,
  bounds: Frame,
  ratio = 1,
): Frame {
  return constrainFrame(
    {
      ...frame,
      width: Math.min(width, bounds.x + bounds.width - frame.x),
      height: Math.min(height, bounds.y + bounds.height - frame.y),
    },
    bounds,
    ratio,
  );
}
export function resizeFromCorner(
  frame: Frame,
  dx: number,
  dy: number,
  corner: { x: number; y: number },
  bounds: Frame,
  ratio: number,
  proportional: boolean,
): Frame {
  if (corner.x === 1 && corner.y === 1 && !frame.rotation && !proportional)
    return resizeFrameWithin(
      frame,
      frame.width + dx,
      frame.height + dy,
      bounds,
      ratio,
    );
  const angle = ((frame.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const alongX = dx * cos + (dy * sin) / ratio;
  const alongY = dy * cos - dx * sin * ratio;
  let width = Math.max(4, frame.width + alongX * corner.x);
  let height = Math.max(4, frame.height + alongY * corner.y);
  if (proportional) {
    const sx = width / frame.width;
    const sy = height / frame.height;
    const scale = Math.abs(1 - sx) >= Math.abs(1 - sy) ? sx : sy;
    width = frame.width * scale;
    height = frame.height * scale;
  }
  const x = ((width - frame.width) * corner.x) / 2;
  const y = ((height - frame.height) * corner.y) / 2;
  return constrainFrame(
    {
      ...frame,
      width,
      height,
      x: frame.x + (frame.width - width) / 2 + x * cos - (y * sin) / ratio,
      y: frame.y + (frame.height - height) / 2 + x * sin * ratio + y * cos,
    },
    bounds,
    ratio,
  );
}
export function frameAtPoint(frames: Frame[], point: Point, ratio = 1): number {
  return (
    frames
      .map((frame, index) => ({ frame, index }))
      .sort(
        (a, b) =>
          (b.frame.zIndex ?? 10) - (a.frame.zIndex ?? 10) || b.index - a.index,
      )
      .find(({ frame }) => {
        const r = (-(frame.rotation ?? 0) * Math.PI) / 180,
          dx = (point.x - frame.x - frame.width / 2) * ratio,
          dy = point.y - frame.y - frame.height / 2;
        return (
          Math.abs(dx * Math.cos(r) - dy * Math.sin(r)) <=
            (frame.width * ratio) / 2 &&
          Math.abs(dx * Math.sin(r) + dy * Math.cos(r)) <= frame.height / 2
        );
      })?.index ?? -1
  );
}
export function panPhoto(
  start: Point,
  dx: number,
  dy: number,
  frame: { width: number; height: number; rotation?: number },
  photo: {
    width: number;
    height: number;
    zoom?: number;
    fit?: "cover" | "contain";
    flipX?: boolean;
  },
): Point {
  const angle = ((frame.rotation ?? 0) * Math.PI) / 180,
    x = dx * Math.cos(angle) + dy * Math.sin(angle),
    y = -dx * Math.sin(angle) + dy * Math.cos(angle);
  const scaleToFit = photo.fit === "contain" ? Math.min : Math.max;
  const fit = scaleToFit(
      frame.width / photo.width,
      frame.height / photo.height,
    ),
    zoom = photo.zoom ?? 1;
  const overflowX = photo.width * fit * zoom - frame.width,
    overflowY = photo.height * fit * zoom - frame.height;
  return {
    x:
      overflowX > 0.1
        ? Math.max(
            0,
            Math.min(100, start.x - ((photo.flipX ? -x : x) / overflowX) * 100),
          )
        : start.x,
    y:
      overflowY > 0.1
        ? Math.max(0, Math.min(100, start.y - (y / overflowY) * 100))
        : start.y,
  };
}
