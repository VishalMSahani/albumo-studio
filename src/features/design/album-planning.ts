import type { AlbumPage, DesignPhoto } from "./document";
import { applyLayout, recommendLayouts } from "./layout-model";

export const ARRANGEMENT_STYLES = [
  "Spacious",
  "Balanced",
  "Photo-rich",
] as const;
export type ArrangementStyle = (typeof ARRANGEMENT_STYLES)[number];

export function suggestArrangement(
  pages: readonly AlbumPage[],
  photos: readonly DesignPhoto[],
  ratio: number,
  theme: string,
  style: ArrangementStyle,
  coverPhotoIds: readonly string[],
) {
  const unlocked = pages.filter((page) => !page.locked).length;
  if (!unlocked) return null;
  const reserved = new Set([
    ...coverPhotoIds,
    ...pages
      .filter((page) => page.locked)
      .flatMap((page) => page.photos.map((photo) => photo.assetId)),
  ]);
  const available = photos.filter((photo) => !reserved.has(photo.id));
  if (available.length < unlocked) return null;
  const preferred = style === "Spacious" ? 1 : style === "Photo-rich" ? 12 : 3;
  let remainingPhotos = Math.min(available.length, unlocked * preferred);
  let remainingPages = unlocked;
  let cursor = 0;
  const group =
    theme === "travel" || theme === "editorial"
      ? "Editorial"
      : theme === "celebration"
        ? "Collage"
        : "Simple";
  const planned = pages.map((page) => {
    if (page.locked) return page;
    const count = Math.ceil(remainingPhotos / remainingPages);
    const picked = available.slice(cursor, cursor + count);
    cursor += count;
    remainingPhotos -= count;
    remainingPages--;
    const layouts = recommendLayouts(picked, ratio).filter(
      (layout) => layout.frames.length === count && !layout.textBlocks?.length,
    );
    const matchingTheme = layouts.findIndex((layout) => layout.group === group);
    const chosen =
      layouts[matchingTheme >= 0 && matchingTheme < 2 ? matchingTheme : 0]!;
    return {
      ...applyLayout(page, chosen),
      photos: picked.map((photo, slot) => ({
        assetId: photo.id,
        x: 50,
        y: 50,
        slot,
      })),
    };
  });
  return { pages: planned, photoCount: cursor, pageCount: unlocked };
}

export function shufflePhotoOrder(
  ids: readonly string[],
  random = Math.random,
) {
  const order = [...ids];
  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [order[index], order[other]] = [order[other]!, order[index]!];
  }
  if (order.length > 1 && order.every((id, index) => id === ids[index])) {
    order.push(order.shift()!);
  }
  return order;
}

export function moveAlbumPage(
  pages: readonly AlbumPage[],
  from: number,
  to: number,
) {
  if (
    !pages[from] ||
    !pages[to] ||
    pages[from].locked ||
    pages[to].locked ||
    from === to
  )
    return null;
  const slots = pages.flatMap((page, index) => (page.locked ? [] : [index]));
  const ordered = slots.map((index) => pages[index]);
  ordered.splice(
    slots.indexOf(to),
    0,
    ordered.splice(slots.indexOf(from), 1)[0]!,
  );
  let next = 0;
  return pages.map((page) => (page.locked ? page : ordered[next++]!));
}

export function copyAlbumPage(
  pages: readonly AlbumPage[],
  from: number,
  to: number,
) {
  const source = pages[from];
  const destination = pages[to];
  if (!source || !destination || destination.locked || from === to) return null;
  return pages.map((page, index) =>
    index !== to
      ? page
      : {
          ...source,
          id: destination.id,
          locked: undefined,
          // A copied page can be edited independently of its source.
          textBlocks: source.textBlocks?.map((text) => ({
            ...text,
            id: crypto.randomUUID(),
          })),
          elements: source.elements?.map((element) => ({
            ...element,
            id: crypto.randomUUID(),
          })),
        },
  );
}
