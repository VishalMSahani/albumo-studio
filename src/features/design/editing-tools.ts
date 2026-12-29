import { constrainFrame, motionBounds } from "./editing-geometry";
import type { AlbumDocument } from "./document";
import {
  applyLayout,
  boundedFrame,
  layoutById,
  pageFrames,
  photoAt,
  type Frame,
} from "./layout-model";
import {
  objectPage,
  patchObjectPage,
  type ObjectTarget,
} from "./object-commands";

export function selectedFrame(
  doc: AlbumDocument,
  target: ObjectTarget,
): Frame | undefined {
  const page = objectPage(doc, target);
  if (!page) return;
  const { kind, id } = target.selection;
  return kind === "photo"
    ? pageFrames(page, target.page < 0)[Number(id)]
    : kind === "text"
      ? page.textBlocks?.find((t) => t.id === id)
      : page.elements?.find((t) => t.id === id);
}
export function updateObjectFrame(
  doc: AlbumDocument,
  target: ObjectTarget,
  patch: Partial<Frame>,
  ratio = 1,
  allowTrim = false,
): AlbumDocument {
  const page = objectPage(doc, target),
    frame = selectedFrame(doc, target);
  if (!page || page.locked || !frame) return doc;
  const next = constrainFrame(
    { ...frame, ...patch },
    motionBounds(page, target.page < 0, target.selection.kind === "photo", allowTrim),
    ratio,
  );
  const { kind, id } = target.selection;
  return patchObjectPage(
    doc,
    target.page,
    kind === "photo"
      ? {
          frames: pageFrames(page, target.page < 0).map((f, i) =>
            i === Number(id) ? { ...f, ...next } : f,
          ),
        }
      : kind === "text"
        ? {
            textBlocks: page.textBlocks?.map((t) =>
              t.id === id ? { ...t, ...next } : t,
            ),
          }
        : {
            elements: page.elements?.map((t) =>
              t.id === id ? { ...t, ...next } : t,
            ),
          },
  );
}
export function changePageMargin(
  doc: AlbumDocument,
  index: number,
  value: number,
): AlbumDocument {
  const page = index < 0 ? doc.cover : doc.pages[index];
  if (!page || page.locked || !Number.isFinite(value)) return doc;
  const margin = Math.max(0, Math.min(12, value));
  const appearance = { ...page.appearance, margin };
  // Custom / manually moved frames need the same inset change as built-in layouts.
  let frames = page.frames;
  if (frames?.length) {
    const oldRegion = pageFrames(
      { ...page, frames: undefined, layout: "full" },
      index < 0,
    )[0]!;
    const newRegion = pageFrames(
      { ...page, frames: undefined, layout: "full", appearance },
      index < 0,
    )[0]!;
    frames = frames.map((frame) => ({
      ...frame,
      ...boundedFrame({
        ...frame,
        x:
          newRegion.x +
          ((frame.x - oldRegion.x) * newRegion.width) / oldRegion.width,
        y:
          newRegion.y +
          ((frame.y - oldRegion.y) * newRegion.height) / oldRegion.height,
        width: (frame.width * newRegion.width) / oldRegion.width,
        height: (frame.height * newRegion.height) / oldRegion.height,
      }),
    }));
  }
  const next = { ...page, appearance, ...(frames ? { frames } : {}) };
  return index < 0
    ? { ...doc, cover: { ...doc.cover, ...next } }
    : {
        ...doc,
        pages: doc.pages.map((p, i) => (i === index ? { ...p, ...next } : p)),
      };
}
export function changePageLayout(
  doc: AlbumDocument,
  index: number,
  id: string,
  fullBleed = false,
  preferredSlot?: number,
): AlbumDocument {
  const page = index < 0 ? doc.cover : doc.pages[index];
  if (!page || page.locked || (index < 0 && id !== "full")) return doc;
  if (index < 0) {
    const next = {
      ...doc,
      cover: { ...doc.cover, frames: undefined, layoutName: "One photograph" },
    };
    return fullBleed ? changePageMargin(next, index, 0) : next;
  }
  const source = doc.pages[index]!;
  const preferred =
    preferredSlot === undefined
      ? undefined
      : photoAt(source.photos, preferredSlot);
  const photos = id === "full" && preferred ? [preferred] : source.photos;
  const next = {
    ...doc,
    pages: doc.pages.map((p, i) =>
      i === index ? applyLayout({ ...p, photos }, layoutById(id)) : p,
    ),
  };
  return fullBleed ? changePageMargin(next, index, 0) : next;
}
