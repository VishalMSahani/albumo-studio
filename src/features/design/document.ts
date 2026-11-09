import type { BusinessAlbumSource } from "../../../../packages/business-album-contracts/index";
import type { Configuration } from "../collection/types";
import type { PageAppearance } from "./page-appearance";
export type Placement = { assetId: string; x: number; y: number };
export type AlbumPage = {
  id: string;
  layout: "full" | "duo";
  caption: string;
  appearance?: PageAppearance;
  photos: Placement[];
};
export type AlbumDocument = {
  version: 1;
  template: "everyday" | "travel" | "celebration";
  cover: {
    title: string;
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
  businessId?: string;
  source?: BusinessAlbumSource;
  revision: number;
  title: string;
  archived: boolean;
  configuration: Configuration;
  pageCount: number;
  document: AlbumDocument | null;
  photos: DesignPhoto[];
};
export function makeDocument(data: DesignData): AlbumDocument {
  let cursor = 0;
  const doubles = Math.min(
    data.pageCount,
    Math.max(0, data.photos.length - data.pageCount),
  );
  return {
    version: 1,
    template: "everyday",
    cover: {
      title: data.configuration.personalText.slice(0, 120) || data.title,
      photo: data.photos[0]
        ? { assetId: data.photos[0].id, x: 50, y: 50 }
        : null,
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
