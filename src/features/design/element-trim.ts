import {
  boundedFrame,
  type ElementPlacement,
  type Frame,
} from "./layout-model";

export const FULL_ARTWORK = {
  x: 0,
  y: 0,
  width: 100,
  height: 100,
} satisfies Frame;
export type TrimEdges = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};
export const EMPTY_TRIM = { left: 0, top: 0, right: 0, bottom: 0 };

/** Move the selection to the retained area without moving the image under it. */
export function trimElementFrame(
  element: ElementPlacement,
  edges: TrimEdges,
  ratio = 1,
): ElementPlacement {
  if (!Object.values(edges).some(Boolean)) return element;
  const keepX = (100 - edges.left - edges.right) / 100;
  const keepY = (100 - edges.top - edges.bottom) / 100;
  if (element.width * keepX < 2 || element.height * keepY < 2) return element;

  const width = element.width * keepX;
  const height = element.height * keepY;
  const localX = (element.width * (edges.left - edges.right)) / 200;
  const localY = (element.height * (edges.top - edges.bottom)) / 200;
  const angle = ((element.rotation ?? 0) * Math.PI) / 180;
  const retained = element.frameCrop ?? FULL_ARTWORK;
  return {
    ...element,
    ...boundedFrame({
      ...element,
      width,
      height,
      x:
        element.x +
        (element.width - width) / 2 +
        localX * Math.cos(angle) -
        (localY * Math.sin(angle)) / ratio,
      y:
        element.y +
        (element.height - height) / 2 +
        localX * Math.sin(angle) * ratio +
        localY * Math.cos(angle),
    }),
    frameCrop: {
      x: retained.x + (retained.width * edges.left) / 100,
      y: retained.y + (retained.height * edges.top) / 100,
      width: retained.width * keepX,
      height: retained.height * keepY,
    },
  };
}

/** Convert the visible artwork bounds to trim values for the current frame. */
export function fitArtworkFrame(
  element: ElementPlacement,
  source: { width: number; height: number },
  ratio: number,
  alpha: Frame = FULL_ARTWORK,
): TrimEdges {
  const crop = element.frameCrop ?? FULL_ARTWORK;
  const width = (element.width * ratio * 100) / crop.width;
  const height = (element.height * 100) / crop.height;
  const scale =
    Math.min(width / source.width, height / source.height) *
    (element.crop?.zoom ?? 1);
  const w = source.width * scale;
  const h = source.height * scale;
  const anchorX = (element.crop?.x ?? 50) / 100;
  const anchorY = (element.crop?.y ?? 50) / 100;
  const imageLeft =
    width * anchorX - w * (element.flipX ? 1 - anchorX : anchorX);
  const imageTop = (height - h) * anchorY;
  const left =
    imageLeft +
    ((element.flipX ? 100 - alpha.x - alpha.width : alpha.x) * w) / 100;
  const top = imageTop + (alpha.y * h) / 100;
  const x = (((left / width) * 100 - crop.x) / crop.width) * 100;
  const y = (((top / height) * 100 - crop.y) / crop.height) * 100;
  const right = 100 - x - (((alpha.width * w) / width) * 100) / crop.width;
  const bottom = 100 - y - (((alpha.height * h) / height) * 100) / crop.height;
  const trim = (value: number) => Math.max(0, Math.floor(value * 10) / 10);
  return {
    left: trim(x),
    top: trim(y),
    right: trim(right),
    bottom: trim(bottom),
  };
}

export async function illustrationAlphaBounds(
  url: string,
  signal: AbortSignal,
): Promise<Frame | undefined> {
  const response = await fetch(url, { signal, credentials: "omit" });
  if (!response.ok) return;
  const bitmap = await createImageBitmap(await response.blob());
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    let left = width,
      top = height,
      right = 0,
      bottom = 0;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (!data[(y * width + x) * 4 + 3]) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    if (!(left < right && top < bottom)) return;
    return {
      x: (left / width) * 100,
      y: (top / height) * 100,
      width: ((right - left) / width) * 100,
      height: ((bottom - top) / height) * 100,
    };
  } finally {
    bitmap.close();
  }
}
