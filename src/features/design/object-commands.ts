import {
  boundedFrame,
  pageFrames,
  photoAt,
  placePhoto,
  type TextBlock,
  type ElementPlacement,
  type PhotoPlacement,
  type LayoutFields,
} from "./layout-model";
import type { AlbumDocument } from "./document";
export type ObjectSelection = {
  kind: "photo" | "text" | "element";
  id: string;
};
export type ObjectTarget = { page: number; selection: ObjectSelection };
export type ObjectAction =
  | "copy"
  | "cut"
  | "paste"
  | "duplicate"
  | "delete"
  | "forward"
  | "backward"
  | "info"
  | "edit";
export type ClipboardObject =
  | { kind: "photo"; value: PhotoPlacement }
  | { kind: "text"; value: TextBlock }
  | { kind: "element"; value: ElementPlacement };
export type DesignActions = {
  run: (action: ObjectAction, target?: ObjectTarget) => void;
  can: (action: ObjectAction, target?: ObjectTarget) => boolean;
};
export const objectPage = (doc: AlbumDocument, target: ObjectTarget) =>
  target.page < 0 ? doc.cover : doc.pages[target.page];
export function readObject(
  doc: AlbumDocument,
  target: ObjectTarget,
): ClipboardObject | null {
  const page = objectPage(doc, target);
  if (!page) return null;
  const { kind, id } = target.selection;
  if (kind === "photo") {
    const value =
      target.page < 0
        ? page === doc.cover
          ? doc.cover.photo
          : null
        : photoAt(doc.pages[target.page]?.photos, Number(id));
    return value ? { kind, value } : null;
  }
  if (kind === "text") {
    const value = page.textBlocks?.find((t) => t.id === id);
    return value ? { kind, value } : null;
  }
  const value = page.elements?.find((t) => t.id === id);
  return value ? { kind, value } : null;
}
export function patchObjectPage(
  doc: AlbumDocument,
  index: number,
  patch: LayoutFields & {
    photos?: PhotoPlacement[];
    photo?: PhotoPlacement | null;
  },
): AlbumDocument {
  const page = index < 0 ? doc.cover : doc.pages[index];
  if (!page || page.locked) return doc;
  return index < 0
    ? { ...doc, cover: { ...doc.cover, ...patch } }
    : {
        ...doc,
        pages: doc.pages.map((p, i) => (i === index ? { ...p, ...patch } : p)),
      };
}
export function deleteObject(doc: AlbumDocument, target: ObjectTarget) {
  const page = objectPage(doc, target);
  if (!page || page.locked || !readObject(doc, target)) return doc;
  if (target.selection.kind === "photo")
    return patchObjectPage(
      doc,
      target.page,
      target.page < 0
        ? { photo: null }
        : {
            photos: placePhoto(
              doc.pages[target.page]!.photos,
              Number(target.selection.id),
              null,
            ),
          },
    );
  if (target.selection.kind === "text")
    return patchObjectPage(doc, target.page, {
      textBlocks: page.textBlocks?.filter((t) => t.id !== target.selection.id),
    });
  return patchObjectPage(doc, target.page, {
    elements: page.elements?.filter((t) => t.id !== target.selection.id),
  });
}
export function canPasteObject(
  doc: AlbumDocument,
  target: ObjectTarget,
  item: ClipboardObject,
  duplicate = false,
): boolean {
  const page = objectPage(doc, target);
  if (!page || page.locked) return false;
  if (item.kind !== "photo")
    return (
      (item.kind === "text"
        ? page.textBlocks?.length || 0
        : page.elements?.length || 0) < (item.kind === "text" ? 20 : 30)
    );
  const count = pageFrames(page, target.page < 0).length;
  if (!duplicate && target.selection.kind === "photo") {
    const slot = Number(target.selection.id);
    return Number.isInteger(slot) && slot >= 0 && slot < count;
  }
  return target.page < 0
    ? !doc.cover.photo
    : Array.from({ length: count }, (_, i) => i).some(
        (i) => !photoAt(doc.pages[target.page]?.photos, i),
      );
}
export function pasteObject(
  doc: AlbumDocument,
  target: ObjectTarget,
  item: ClipboardObject,
  duplicate = false,
): { document: AlbumDocument; target: ObjectTarget } | null {
  const page = objectPage(doc, target);
  if (!page || page.locked) return null;
  if (item.kind === "photo") {
    const frameCount = pageFrames(page, target.page < 0).length;
    const empty =
      target.page < 0
        ? doc.cover.photo
          ? -1
          : 0
        : (Array.from({ length: frameCount }, (_, i) => i).find(
            (i) => !photoAt(doc.pages[target.page]?.photos, i),
          ) ?? -1);
    const slot =
      !duplicate && target.selection.kind === "photo"
        ? Number(target.selection.id)
        : empty;
    if (slot < 0 || slot >= frameCount) return null;
    const { slot: oldSlot, ...value } = item.value;
    void oldSlot;
    const document = patchObjectPage(
      doc,
      target.page,
      target.page < 0
        ? { photo: value }
        : { photos: placePhoto(doc.pages[target.page]!.photos, slot, value) },
    );
    return {
      document,
      target: {
        page: target.page,
        selection: { kind: "photo", id: String(slot) },
      },
    };
  }
  const values =
    item.kind === "text" ? page.textBlocks || [] : page.elements || [];
  if (values.length >= (item.kind === "text" ? 20 : 30)) return null;
  const value = {
    ...item.value,
    ...boundedFrame({
      ...item.value,
      x: item.value.x + 3,
      y: item.value.y + 3,
    }),
    id: crypto.randomUUID(),
  };
  const document = patchObjectPage(
    doc,
    target.page,
    item.kind === "text"
      ? { textBlocks: [...(page.textBlocks || []), value as TextBlock] }
      : { elements: [...(page.elements || []), value as ElementPlacement] },
  );
  return {
    document,
    target: { page: target.page, selection: { kind: item.kind, id: value.id } },
  };
}
export function shiftObjectLayer(
  doc: AlbumDocument,
  target: ObjectTarget,
  direction: 1 | -1,
) {
  const page = objectPage(doc, target);
  if (!page || page.locked) return doc;
  const frames = pageFrames(page, target.page < 0),
    { kind, id } = target.selection;
  const object =
    kind === "photo"
      ? frames[Number(id)]
      : kind === "text"
        ? page.textBlocks?.find((t) => t.id === id)
        : page.elements?.find((t) => t.id === id);
  if (!object) return doc;
  const current =
    object.zIndex ?? (kind === "photo" ? 10 : kind === "text" ? 30 : 20);
  const all = [
    ...frames.map((f) => f.zIndex ?? 10),
    ...(page.textBlocks || []).map((t) => t.zIndex ?? 30),
    ...(page.elements || []).map((e) => e.zIndex ?? 20),
  ];
  const candidates = all.filter((z) =>
    direction > 0 ? z > current : z < current,
  );
  const neighbor = candidates.length
    ? direction > 0
      ? Math.min(...candidates)
      : Math.max(...candidates)
    : current;
  const zIndex = Math.max(0, Math.min(100, neighbor + direction));
  return patchObjectPage(
    doc,
    target.page,
    kind === "photo"
      ? {
          frames: frames.map((f, i) =>
            i === Number(id) ? { ...f, zIndex } : f,
          ),
        }
      : kind === "text"
        ? {
            textBlocks: page.textBlocks?.map((t) =>
              t.id === id ? { ...t, zIndex } : t,
            ),
          }
        : {
            elements: page.elements?.map((t) =>
              t.id === id ? { ...t, zIndex } : t,
            ),
          },
  );
}
