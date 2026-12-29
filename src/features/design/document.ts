import {
  applyCoverTheme,
  catalogueCover,
  CUSTOM_COVER,
  type CoverWrap,
} from "./cover-model";
import type { BusinessAlbumSource } from "../../../../packages/business-album-contracts/index";
import type { Configuration } from "../collection/types";
import type { PageAppearance } from "./page-appearance";
import type { LayoutFields, PhotoPlacement } from "./layout-model";
export type Placement = PhotoPlacement;
export type AlbumPage = LayoutFields & {
  id: string;
  layout: string;
  caption: string;
  appearance?: PageAppearance;
  photos: Placement[];
};
export type AlbumDocument = {
  version: 1;
  template: string;
  cover: LayoutFields & {
    title: string;
    wrap?: CoverWrap;
    photo: Placement | null;
    appearance?: PageAppearance;
  };
  pages: AlbumPage[];
};
export type DesignPhoto = {
  id: string;
  filename: string;
  width: number;
  height: number;
  previewUrl: string;
};
export type DesignData = {
  processing?: number;
  businessId?: string;
  source?: BusinessAlbumSource;
  revision: number;
  title: string;
  archived: boolean;
  configuration: Configuration;
  pageCount: number;
  document: AlbumDocument | null;
  photos: DesignPhoto[];
  elements?: StudioElement[];
};
export function makeDocument(data: DesignData): AlbumDocument {
  let cursor = 0;
  const doubles = Math.min(
    data.pageCount,
    Math.max(0, data.photos.length - data.pageCount),
  );
  const theme = catalogueCover(data.configuration.productName);
  const title = (
    theme.id === CUSTOM_COVER.id
      ? data.configuration.personalText || data.title
      : theme.title
  ).slice(0, 120);
  return {
    version: 1,
    template: ["India", "World"].includes(theme.category)
      ? "travel"
      : "everyday",
    cover: {
      title,
      wrap: {
        ...applyCoverTheme(theme, title),
        subtitle:
          theme.id === CUSTOM_COVER.id
            ? ""
            : data.configuration.personalText.slice(0, 56),
      },
      photo: null,
    },
    pages: Array.from({ length: data.pageCount }, (_, index) => ({
      id: crypto.randomUUID(),
      caption: "",
      layout: index < doubles ? "duo" : "full",
      photos: Array.from(
        { length: index < doubles ? 2 : 1 },
        () => data.photos[cursor++],
      )
        .filter(Boolean)
        .map((photo) => ({ assetId: photo.id, x: 50, y: 50 })),
    })),
  };
}

export type StudioElement = {
  id: string;
  name: string;
  category: string;
  tags: string[];
  width: number | null;
  height: number | null;
  previewUrl: string | null;
  active: boolean;
  revision: number;
  kind: "ELEMENT" | "LAYOUT";
  definition?: {
    frames: import("./layout-model").Frame[];
    textBlocks?: import("./layout-model").TextBlock[];
    group?: "Simple" | "Editorial" | "Collage";
  } | null;
};
