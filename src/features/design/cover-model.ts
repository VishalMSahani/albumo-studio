import { COVER_PRESETS } from "./cover-presets";
import type { FontId, TextBlock } from "./layout-model";

export const COVER_SYMBOLS = {
  none: "",
  hearts: "\u2665\uFE0F",
  sparkles: "\u2728",
  plane: "\u2708\uFE0F",
  mountain: "\u26F0\uFE0F",
  palm: "\u{1F334}",
  camera: "\u{1F4F7}",
  flower: "\u{1F33C}",
  rings: "\u{1F48D}",
  party: "\u{1F389}",
  paw: "\u{1F43E}",
  moon: "\u{1F319}",
} as const;

const illustrationIds = new Set<string>(
  COVER_PRESETS.filter(([id, , , , , icon]) => id === icon).map(([id]) => id),
);
export const validCoverIcon = (icon: string) =>
  Object.hasOwn(COVER_SYMBOLS, icon) || illustrationIds.has(icon);
export const coverIllustration = (icon: string) =>
  illustrationIds.has(icon) ? "/studio-cover/v1/" + icon + ".webp" : null;
export const coverSymbol = (icon: string) =>
  Object.hasOwn(COVER_SYMBOLS, icon)
    ? COVER_SYMBOLS[icon as keyof typeof COVER_SYMBOLS]
    : "";
export const BACK_COVER_PHOTO = {
  x: 13,
  y: 23,
  width: 74,
  height: 48,
} as const;
export const FRONT_COVER_AREAS = {
  title: { x: 5, y: 6, width: 90, height: 22 },
  subtitle: { x: 7, y: 28, width: 86, height: 8 },
  icon: { x: 0, y: 37, width: 100, height: 59 },
};
export const BACK_COVER_LAYOUTS = {
  single: { label: "One photo", frames: [BACK_COVER_PHOTO] },
  wide: {
    label: "Wide photo",
    frames: [{ x: 6, y: 19, width: 88, height: 54 }],
  },
  pair: {
    label: "Two photos",
    frames: [
      { x: 7, y: 19, width: 41, height: 54 },
      { x: 52, y: 19, width: 41, height: 54 },
    ],
  },
  triptych: {
    label: "Three photos",
    frames: [
      { x: 6, y: 19, width: 27, height: 54 },
      { x: 36.5, y: 19, width: 27, height: 54 },
      { x: 67, y: 19, width: 27, height: 54 },
    ],
  },
} as const;
export const BACK_COVER_LAYOUT_IDS = [
  "single",
  "wide",
  "pair",
  "triptych",
] as const;
export type BackCoverLayout = (typeof BACK_COVER_LAYOUT_IDS)[number];
type BackPhoto = {
  assetId: string;
  x: number;
  y: number;
  slot?: number | undefined;
  zoom?: number | undefined;
};
export function backCoverFrames(wrap: {
  backLayout?: BackCoverLayout | undefined;
}) {
  return BACK_COVER_LAYOUTS[wrap.backLayout ?? "single"].frames;
}
export function coverPhotos<T extends BackPhoto>(cover: {
  photo: T | null;
  wrap?: { backPhotos?: T[] | undefined } | undefined;
}): T[] {
  return [
    ...(cover.photo ? [cover.photo] : []),
    ...(cover.wrap?.backPhotos ?? []),
  ];
}
export function backCoverPhoto<T extends BackPhoto>(
  cover: {
    photo: T | null;
    wrap?: { backPhotos?: T[] | undefined } | undefined;
  },
  slot: number,
) {
  return slot === 0
    ? cover.photo
    : (cover.wrap?.backPhotos?.find((photo) => photo.slot === slot) ?? null);
}
export const coverFrameStyle = ({
  x,
  y,
  width,
  height,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
}) => ({
  position: "absolute" as const,
  left: x + "%",
  top: y + "%",
  width: width + "%",
  height: height + "%",
});

export const DISPLAY_SPINE_RATIO = 0.085;

type CoverFont = "display" | "serif" | "modern";
const defaultCoverFont = {
  display: "bebas-neue",
  serif: "cormorant-garamond",
  modern: "sans",
} satisfies Record<CoverFont, FontId>;
export const coverFontId = (wrap: Pick<CoverWrap, "font" | "fontId">) =>
  wrap.fontId ?? defaultCoverFont[wrap.font];
export type CoverTheme = {
  id: string;
  title: string;
  category: string;
  background: string;
  ink: string;
  icon: string;
  font: CoverFont;
};
export const COVER_TEXT_LABELS = {
  title: "Cover title",
  subtitle: "Subtitle or year",
  spine: "Spine text",
} as const;
export type CoverTextField = keyof typeof COVER_TEXT_LABELS;
export type CoverTextFormat = Pick<
  TextBlock,
  | "font"
  | "fontSize"
  | "color"
  | "align"
  | "bold"
  | "italic"
  | "underline"
  | "strikethrough"
>;

type CoverTextStyle = {
  [Key in keyof CoverTextFormat]?: CoverTextFormat[Key] | undefined;
};

export type CoverWrap = {
  themeId: string;
  background: string;
  ink: string;
  icon: string;
  backIcon: string;
  spine: string;
  subtitle: string;
  font: CoverFont;
  fontId?: FontId | undefined;
  textStyles?:
    Partial<Record<CoverTextField, CoverTextStyle | undefined>> | undefined;
  frontElementId?: string | undefined;
  backLayout?: BackCoverLayout | undefined;
  backPhotos?: BackPhoto[] | undefined;
};
export function coverTextFormat(
  wrap: CoverWrap,
  field: CoverTextField,
): CoverTextFormat {
  const style = wrap.textStyles?.[field];
  return {
    font: style?.font ?? coverFontId(wrap),
    color: style?.color ?? wrap.ink,
    fontSize: style?.fontSize ?? 100,
    align: style?.align ?? "center",
    bold: style?.bold ?? field !== "subtitle",
    italic: style?.italic,
    underline: style?.underline,
    strikethrough: style?.strikethrough,
  };
}
export const CUSTOM_COVER: CoverTheme = {
  id: "custom",
  title: "Custom cover",
  category: "Custom",
  background: "#f2e8e2",
  ink: "#59403d",
  icon: "none",
  font: "modern",
};

export const coverKey = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/\s+(?:photo\s+)?(?:book|album)$/i, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const CATALOGUE_COVERS: CoverTheme[] = COVER_PRESETS.map(
  ([id, title, category, background, ink, icon]) => ({
    id,
    title,
    category,
    background,
    ink,
    icon,
    font: category === "India" || category === "World" ? "display" : "serif",
  }),
);
const themes = new Map(CATALOGUE_COVERS.map((theme) => [theme.id, theme]));

export function catalogueCover(name: string, category?: string): CoverTheme {
  const id = coverKey(name);
  return (
    themes.get(id) ??
    (id && !/^custom(?:-|$)/.test(id)
      ? {
          ...CUSTOM_COVER,
          id,
          title:
            name.replace(/\s+(?:photo\s+)?(?:book|album)$/i, "").trim() || name,
          category: category || "Photo albums",
        }
      : CUSTOM_COVER)
  );
}

export function applyCoverTheme(
  theme: CoverTheme,
  title: string,
  previous?: CoverWrap,
): CoverWrap {
  return {
    themeId: theme.id,
    background: theme.background,
    ink: theme.ink,
    icon: theme.icon,
    backIcon:
      previous && previous.backIcon !== previous.icon
        ? previous.backIcon
        : theme.icon,
    spine: title.slice(0, 64),
    subtitle: previous?.subtitle ?? "",
    font: theme.font,
    ...(previous?.backLayout ? { backLayout: previous.backLayout } : {}),
    ...(previous?.backPhotos?.length
      ? { backPhotos: previous.backPhotos }
      : {}),
  };
}

export function coverComplete(cover: {
  wrap?: CoverWrap | undefined;
  photo: unknown;
}) {
  return !!cover.wrap || !!cover.photo;
}

/** Read a wrapped book with a white inside cover facing its first and last numbered pages. */
export function bookSpreads(
  pageCount: number,
  wrapped: boolean,
): (number | null)[][] {
  const leaves: (number | null)[] = Array.from(
    { length: pageCount },
    (_, index) => index,
  );
  if (wrapped) {
    leaves.unshift(null);
    leaves.push(null);
  }
  const result: (number | null)[][] = [[-1]];
  for (let i = 0; i < leaves.length; i += 2)
    result.push(leaves.slice(i, i + 2));
  return result;
}
