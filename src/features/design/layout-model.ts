export const FONT_LIBRARY = [
  {
    id: "sans",
    label: "Modern",
    family: '"DM Sans", Arial, sans-serif',
    group: "Sans",
  },
  {
    id: "serif",
    label: "Editorial",
    family: "Georgia, serif",
    group: "Serif",
  },
  {
    id: "classic",
    label: "Classic",
    family: '"Times New Roman", serif',
    group: "Serif",
  },
  {
    id: "lora",
    label: "Lora",
    family: '"Albumo Lora", serif',
    group: "Serif",
  },
  {
    id: "merriweather",
    label: "Merriweather",
    family: '"Albumo Merriweather", serif',
    group: "Serif",
  },
  {
    id: "playfair-display",
    label: "Playfair Display",
    family: '"Albumo Playfair Display", serif',
    group: "Serif",
  },
  {
    id: "cormorant-garamond",
    label: "Cormorant Garamond",
    family: '"Albumo Cormorant Garamond", serif',
    group: "Serif",
  },
  {
    id: "eb-garamond",
    label: "EB Garamond",
    family: '"Albumo EB Garamond", serif',
    group: "Serif",
  },
  {
    id: "libre-baskerville",
    label: "Libre Baskerville",
    family: '"Albumo Libre Baskerville", serif',
    group: "Serif",
  },
  {
    id: "montserrat",
    label: "Montserrat",
    family: '"Albumo Montserrat", sans-serif',
    group: "Sans",
  },
  {
    id: "poppins",
    label: "Poppins",
    family: '"Albumo Poppins", sans-serif',
    group: "Sans",
  },
  {
    id: "open-sans",
    label: "Open Sans",
    family: '"Albumo Open Sans", sans-serif',
    group: "Sans",
  },
  {
    id: "raleway",
    label: "Raleway",
    family: '"Albumo Raleway", sans-serif',
    group: "Sans",
  },
  {
    id: "nunito",
    label: "Nunito",
    family: '"Albumo Nunito", sans-serif',
    group: "Sans",
  },
  {
    id: "quicksand",
    label: "Quicksand",
    family: '"Albumo Quicksand", sans-serif',
    group: "Sans",
  },
  {
    id: "oswald",
    label: "Oswald",
    family: '"Albumo Oswald", sans-serif',
    group: "Display",
  },
  {
    id: "bebas-neue",
    label: "Bebas Neue",
    family: '"Albumo Bebas Neue", sans-serif',
    group: "Display",
  },
  {
    id: "caveat",
    label: "Caveat",
    family: '"Albumo Caveat", cursive',
    group: "Handwriting",
  },
  {
    id: "dancing-script",
    label: "Dancing Script",
    family: '"Albumo Dancing Script", cursive',
    group: "Handwriting",
  },
  {
    id: "pacifico",
    label: "Pacifico",
    family: '"Albumo Pacifico", cursive',
    group: "Handwriting",
  },
  {
    id: "great-vibes",
    label: "Great Vibes",
    family: '"Albumo Great Vibes", cursive',
    group: "Handwriting",
  },
] as const;
export type FontId = (typeof FONT_LIBRARY)[number]["id"];
export const FONT_IDS = FONT_LIBRARY.map((font) => font.id) as [
  FontId,
  ...FontId[],
];
export function fontFamily(id: FontId | undefined) {
  return (
    FONT_LIBRARY.find((font) => font.id === id)?.family ??
    FONT_LIBRARY[0].family
  );
}

/** Shared editable geometry. Generated copies are checked by sync-studio-design.mjs. */
export type Frame = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number | undefined;
  zIndex?: number | undefined;
};
export type PhotoPlacement = {
  assetId: string;
  x: number;
  y: number;
  slot?: number | undefined;
  zoom?: number | undefined;
};
export type TextBlock = Frame & {
  id: string;
  text: string;
  font: FontId;
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
  bold?: boolean | undefined;
  italic?: boolean | undefined;
  underline?: boolean | undefined;
  strikethrough?: boolean | undefined;
};
export type ElementPlacement = Frame & {
  id: string;
  assetId: string;
  opacity?: number | undefined;
  flipX?: boolean | undefined;
  crop?: { x: number; y: number; zoom: number } | undefined;
  frameCrop?: Pick<Frame, "x" | "y" | "width" | "height"> | undefined;
};
export type LayoutFields = {
  frames?: Frame[] | undefined;
  textBlocks?: TextBlock[] | undefined;
  elements?: ElementPlacement[] | undefined;
  background?: string | undefined;
  locked?: boolean | undefined;
  layoutName?: string | undefined;
};
export type PageLike = LayoutFields & {
  layout?: string | undefined;
  caption?: string | undefined;
  photos?: PhotoPlacement[] | undefined;
  appearance?:
    | {
        margin?: number | undefined;
        font?: FontId | undefined;
        fontSize?: number | undefined;
        align?: "left" | "center" | "right" | undefined;
      }
    | undefined;
};
export type Layout = {
  id: string;
  name: string;
  group: "Simple" | "Editorial" | "Collage";
  frames: Frame[];
  orientations?: string[] | undefined;
  textBlocks?: Omit<TextBlock, "id">[] | undefined;
};
const f = (x: number, y: number, width: number, height: number): Frame => ({
  x,
  y,
  width,
  height,
});
const grid = (columns: number, rows: number, gap = 3): Frame[] =>
  Array.from({ length: columns * rows }, (_, i) =>
    f(
      ((i % columns) * (100 + gap)) / columns,
      (Math.floor(i / columns) * (100 + gap)) / rows,
      (100 - gap * (columns - 1)) / columns,
      (100 - gap * (rows - 1)) / rows,
    ),
  );
export const LAYOUTS: Layout[] = [
  {
    id: "full",
    name: "One photograph",
    group: "Simple",
    frames: [f(0, 0, 100, 100)],
  },
  { id: "duo", name: "Side by side", group: "Simple", frames: grid(2, 1, 5) },
  { id: "stack", name: "Two stories", group: "Simple", frames: grid(1, 2) },
  {
    id: "portrait-pair",
    name: "Portrait pair",
    group: "Simple",
    frames: [f(7, 0, 38, 100), f(55, 0, 38, 100)],
  },
  {
    id: "panorama",
    name: "Wide horizon",
    group: "Simple",
    frames: [f(0, 20, 100, 60)],
  },
  {
    id: "portrait",
    name: "Portrait study",
    group: "Simple",
    frames: [f(20, 0, 60, 100)],
  },
  {
    id: "square",
    name: "Quiet square",
    group: "Simple",
    frames: [f(10, 10, 80, 80)],
  },
  {
    id: "three-columns",
    name: "Three moments",
    group: "Simple",
    frames: grid(3, 1),
  },
  {
    id: "three-rows",
    name: "A little sequence",
    group: "Simple",
    frames: grid(1, 3),
  },
  {
    id: "four-grid",
    name: "Four favourites",
    group: "Simple",
    frames: grid(2, 2),
  },
  { id: "six-grid", name: "Six moments", group: "Collage", frames: grid(3, 2) },
  {
    id: "six-portrait",
    name: "Portrait collection",
    group: "Collage",
    frames: grid(2, 3),
  },
  {
    id: "nine-grid",
    name: "Nine memories",
    group: "Collage",
    frames: grid(3, 3),
  },
  {
    id: "twelve-grid",
    name: "Contact sheet",
    group: "Collage",
    frames: grid(4, 3),
  },
  {
    id: "hero-left",
    name: "Hero on the left",
    group: "Editorial",
    frames: [f(0, 0, 64, 100), f(67, 0, 33, 48.5), f(67, 51.5, 33, 48.5)],
  },
  {
    id: "hero-right",
    name: "Hero on the right",
    group: "Editorial",
    frames: [f(0, 0, 33, 48.5), f(0, 51.5, 33, 48.5), f(36, 0, 64, 100)],
  },
  {
    id: "hero-top",
    name: "The big picture",
    group: "Editorial",
    frames: [f(0, 0, 100, 64), f(0, 67, 48.5, 33), f(51.5, 67, 48.5, 33)],
  },
  {
    id: "hero-bottom",
    name: "The closing moment",
    group: "Editorial",
    frames: [f(0, 0, 48.5, 33), f(51.5, 0, 48.5, 33), f(0, 36, 100, 64)],
  },
  {
    id: "five-story",
    name: "A day in pictures",
    group: "Collage",
    frames: [
      f(0, 0, 64, 64),
      f(67, 0, 33, 30.5),
      f(67, 33.5, 33, 30.5),
      f(0, 67, 48.5, 33),
      f(51.5, 67, 48.5, 33),
    ],
  },
  {
    id: "five-gallery",
    name: "Gallery wall",
    group: "Collage",
    frames: [
      f(0, 0, 48.5, 48.5),
      f(51.5, 0, 48.5, 48.5),
      f(0, 51.5, 31.33, 48.5),
      f(34.33, 51.5, 31.33, 48.5),
      f(68.66, 51.5, 31.34, 48.5),
    ],
  },
  {
    id: "four-strips",
    name: "Four horizons",
    group: "Collage",
    frames: grid(1, 4),
  },
  {
    id: "four-portraits",
    name: "Four portraits",
    group: "Collage",
    frames: grid(4, 1),
  },
  {
    id: "ten-grid",
    name: "Ten highlights",
    group: "Collage",
    frames: grid(5, 2),
  },
  {
    id: "eleven-story",
    name: "Eleven memories",
    group: "Collage",
    frames: [
      f(0, 0, 100, 36),
      ...grid(5, 2).map((a) =>
        f(a.x, 39 + a.y * 0.61, a.width, a.height * 0.61),
      ),
    ],
  },
  {
    id: "eight-grid",
    name: "Eight little things",
    group: "Collage",
    frames: grid(4, 2),
  },
  {
    id: "eight-portrait",
    name: "Collected days",
    group: "Collage",
    frames: grid(2, 4),
  },
  {
    id: "seven-story",
    name: "A full day",
    group: "Collage",
    frames: [
      f(0, 0, 100, 48.5),
      ...grid(3, 2).map((a) =>
        f(a.x, 51.5 + a.y * 0.485, a.width, a.height * 0.485),
      ),
    ],
  },
  {
    id: "photo-note",
    name: "Picture and a note",
    group: "Editorial",
    frames: [f(0, 0, 62, 100)],
    textBlocks: [
      {
        ...f(68, 24, 32, 52),
        text: "A moment worth keeping.",
        font: "serif",
        fontSize: 18,
        color: "#3a2e2a",
        align: "left",
      },
    ],
  },
  {
    id: "note-photo",
    name: "A note and a picture",
    group: "Editorial",
    frames: [f(38, 0, 62, 100)],
    textBlocks: [
      {
        ...f(0, 24, 32, 52),
        text: "The little things.",
        font: "serif",
        fontSize: 18,
        color: "#3a2e2a",
        align: "left",
      },
    ],
  },
  {
    id: "chapter",
    name: "Chapter opener",
    group: "Editorial",
    frames: [f(0, 36, 100, 64)],
    textBlocks: [
      {
        ...f(0, 0, 100, 26),
        text: "A new chapter",
        font: "serif",
        fontSize: 28,
        color: "#3a2e2a",
        align: "center",
      },
    ],
  },
  {
    id: "two-notes",
    name: "Two views, one story",
    group: "Editorial",
    frames: [f(0, 0, 48.5, 74), f(51.5, 0, 48.5, 74)],
    textBlocks: [
      {
        ...f(0, 81, 100, 19),
        text: "Somewhere we will always remember.",
        font: "sans",
        fontSize: 13,
        color: "#3a2e2a",
        align: "center",
      },
    ],
  },
  {
    id: "postcard",
    name: "Postcard",
    group: "Editorial",
    frames: [f(8, 0, 84, 72)],
    textBlocks: [
      {
        ...f(0, 80, 100, 20),
        text: "Wish you were here",
        font: "serif",
        fontSize: 22,
        color: "#3a2e2a",
        align: "center",
      },
    ],
  },
  {
    id: "offset-pair",
    name: "An unexpected pair",
    group: "Editorial",
    frames: [f(0, 0, 58, 70), f(62, 30, 38, 70)],
  },
  {
    id: "triptych",
    name: "Travel journal",
    group: "Editorial",
    frames: [f(0, 0, 100, 55), f(0, 58, 48.5, 42), f(51.5, 58, 48.5, 42)],
  },
];
export const THEMES = [
  {
    id: "everyday",
    name: "Minimal",
    background: "#ffffff",
    ink: "#252525",
    font: "sans",
  },
  {
    id: "travel",
    name: "Travel",
    background: "#f6f0e3",
    ink: "#4b503e",
    font: "sans",
  },
  {
    id: "celebration",
    name: "Celebration",
    background: "#fff4f6",
    ink: "#78404e",
    font: "serif",
  },
  {
    id: "wedding",
    name: "Wedding",
    background: "#fbf7ef",
    ink: "#5a4c42",
    font: "serif",
  },
  {
    id: "baby",
    name: "Baby",
    background: "#f1f6f1",
    ink: "#45584e",
    font: "sans",
  },
  {
    id: "editorial",
    name: "Editorial",
    background: "#f4f2ef",
    ink: "#242424",
    font: "classic",
  },
  {
    id: "scrapbook",
    name: "Scrapbook",
    background: "#f7eedb",
    ink: "#704b34",
    font: "serif",
  },
] as const;
export const layoutById = (id?: string) =>
  LAYOUTS.find((l) => l.id === id) || LAYOUTS[0]!;
export function pageFrames(page: PageLike, cover = false): Frame[] {
  if (page.frames?.length) return page.frames;
  const margin = page.appearance?.margin ?? 6;
  const bottom = margin === 0 ? 0 : cover ? 32 : page.caption ? 20 : margin;
  const region = f(margin, margin, 100 - 2 * margin, 100 - margin - bottom);
  const slots = cover ? [f(0, 0, 100, 100)] : layoutById(page.layout).frames;
  return slots.map((a) =>
    f(
      region.x + (a.x * region.width) / 100,
      region.y + (a.y * region.height) / 100,
      (a.width * region.width) / 100,
      (a.height * region.height) / 100,
    ),
  );
}
export const photoAt = (
  photos: readonly PhotoPlacement[] | undefined,
  slot: number,
) => photos?.find((p, i) => (p.slot ?? i) === slot);
export function pageComplete(page: PageLike) {
  const frames = pageFrames(page);
  return (
    frames.every((_, i) => !!photoAt(page.photos, i)) &&
    page.photos?.length === frames.length
  );
}
export function placePhoto(
  photos: PhotoPlacement[],
  slot: number,
  value: PhotoPlacement | null,
) {
  return [
    ...photos.flatMap((p, i) =>
      (p.slot ?? i) === slot ? [] : [{ ...p, slot: p.slot ?? i }],
    ),
    ...(value ? [{ ...value, slot }] : []),
  ].sort((a, b) => a.slot - b.slot);
}
export function applyLayout<T extends PageLike>(page: T, layout: Layout): T {
  if (page.locked) return page;
  const next: PageLike = {
    ...page,
    layout: layout.id,
    layoutName: layout.name,
    frames: undefined,
    photos: (page.photos || [])
      .slice(0, layout.frames.length)
      .map((p, i) => ({ ...p, slot: i })),
  };
  if (!LAYOUTS.some((l) => l.id === layout.id)) {
    const r = pageFrames({ ...page, layout: "full", frames: undefined })[0]!;
    next.layout = "custom";
    next.frames = layout.frames.map((a) => ({
      ...a,
      x: r.x + (a.x * r.width) / 100,
      y: r.y + (a.y * r.height) / 100,
      width: (a.width * r.width) / 100,
      height: (a.height * r.height) / 100,
    }));
  }
  if (layout.textBlocks && !page.textBlocks?.length) {
    const region = pageFrames({
      ...page,
      layout: "full",
      frames: undefined,
    })[0]!;
    next.textBlocks = layout.textBlocks.map((t) => ({
      ...t,
      id: crypto.randomUUID(),
      x: region.x + (t.x * region.width) / 100,
      y: region.y + (t.y * region.height) / 100,
      width: (t.width * region.width) / 100,
      height: (t.height * region.height) / 100,
    }));
  }
  return next as T;
}
export function recommendLayouts(
  photos: readonly { width: number; height: number }[],
  ratio = 1,
): Layout[] {
  const count = Math.min(12, Math.max(1, photos.length));
  const score = (l: Layout) =>
    Math.abs(l.frames.length - count) * 5 +
    l.frames.reduce((sum, a, i) => {
      const p = photos[i];
      return (
        sum +
        (p
          ? Math.abs(
              Math.log(
                Math.max(
                  0.01,
                  p.width / p.height / ((a.width / a.height) * ratio),
                ),
              ),
            )
          : 0)
      );
    }, 0) /
      l.frames.length;
  return [...LAYOUTS].sort((a, b) => score(a) - score(b));
}
/** Distribute unique photos across every unlocked page, without emptying later pages. */
export function autoArrangePages<T extends PageLike>(
  pages: T[],
  photos: readonly { id: string; width: number; height: number }[],
  ratio = 1,
): T[] | null {
  const unlocked = pages.filter((page) => !page.locked).length;
  if (!unlocked) return pages;
  const fixed = new Set(
    pages
      .filter((page) => page.locked)
      .flatMap((page) => (page.photos || []).map((photo) => photo.assetId)),
  );
  const available = photos.filter((photo) => !fixed.has(photo.id));
  if (available.length < unlocked) return null;
  const total = Math.min(available.length, unlocked * 12);
  let cursor = 0,
    remaining = unlocked;
  return pages.map((page) => {
    if (page.locked) return page;
    const count = Math.min(12, Math.ceil((total - cursor) / remaining));
    const picked = available.slice(cursor, cursor + count);
    cursor += count;
    remaining--;
    const layout = recommendLayouts(picked, ratio).find(
      (layout) => layout.frames.length === count && !layout.textBlocks?.length,
    )!;
    return {
      ...applyLayout(page, layout),
      photos: picked.map((photo, slot) => ({
        assetId: photo.id,
        x: 50,
        y: 50,
        slot,
      })),
    };
  });
}
export function boundedFrame(frame: Frame): Frame {
  const width = Math.max(4, Math.min(100, frame.width)),
    height = Math.max(4, Math.min(100, frame.height));
  return {
    ...frame,
    width,
    height,
    x: Math.max(0, Math.min(100 - width, frame.x)),
    y: Math.max(0, Math.min(100 - height, frame.y)),
  };
}
export const elementIds = (doc: {
  cover: LayoutFields & { wrap?: { frontElementId?: string | undefined } | undefined };
  pages: LayoutFields[];
}) => [
  ...new Set(
    [
      ...(doc.cover.wrap?.frontElementId ? [{ assetId: doc.cover.wrap.frontElementId }] : []),
      ...(doc.cover.elements || []),
      ...doc.pages.flatMap((p) => p.elements || []),
    ].map((e) => e.assetId),
  ),
];
