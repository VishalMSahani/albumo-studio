import type { GallerySelection } from "../gallery-contracts/index.js";

export type BusinessAlbumOccasion = "EVERYDAY" | "FAMILY" | "TRAVEL" | "CELEBRATION" | "OTHER";
export interface BusinessAlbumConfiguration {
  schemaVersion: number;
  productId: string;
  productName: string;
  format: string;
  options: {
    groupId: string;
    kind: string;
    label: string;
    choiceId: string;
    value: string;
    width?: number;
    height?: number;
    unit?: "mm" | "cm" | "in";
  }[];
  quantity: number;
  personalText: string;
  pageCount: number;
  minimumPhotos: number;
  recommendedPhotos: number;
}
export interface BusinessAlbumSource {
  galleryId: string;
  galleryTitle: string;
  clientName: string;
  shareId: string;
  selectionVersion: number;
  photoCount: number;
}
export interface BusinessAlbum {
  id: string;
  businessId: string;
  source: BusinessAlbumSource;
  title: string;
  occasion: BusinessAlbumOccasion;
  revision: number;
  archivedAt: string | null;
  trashedAt: null;
  deleteAfter: null;
  createdAt: string;
  updatedAt: string;
  productId: string;
  configuration: BusinessAlbumConfiguration;
  pageCount: number;
  minimumPhotos: number;
  recommendedPhotos: number;
  designState: "SETUP" | "PHOTOS" | "DESIGN" | "READY";
  readyPhotos: number;
  inCart: false;
  cartNeedsUpdate: false;
  order: null;
  coverPreviewUrl: string | null;
}
export interface BusinessAlbumList { items: BusinessAlbum[]; nextCursor: string | null }
export interface CreateBusinessAlbum {
  requestId: string;
  title: string;
  occasion: BusinessAlbumOccasion;
  selection: {
    productId: string;
    choices: Record<string, string>;
    quantity: number;
    personalText: string;
  };
  source: { galleryId: string; shareId: string; selectionVersion: number };
}
export interface ArchiveBusinessAlbum { baseRevision: number; archived: boolean }
export interface BusinessAlbumSelectionContext {
  gallery: { id: string; businessId: string; title: string; clientName: string };
  selection: GallerySelection;
}
export interface BusinessAlbumPlacement { assetId: string; x: number; y: number; slot?:number; zoom?:number }
export interface BusinessAlbumAppearance {
  margin?: number;
  font?: "sans" | "serif" | "classic";
  fontSize?: number;
  align?: "left" | "center" | "right";
}
export interface BusinessAlbumDocument {
  version: 1;
  template: string;
  cover: { title: string; photo: BusinessAlbumPlacement | null; appearance?: BusinessAlbumAppearance };
  pages: {
    id: string;
    layout: string;
    caption: string;
    appearance?: BusinessAlbumAppearance;
    photos: BusinessAlbumPlacement[];
  }[];
}
export interface BusinessAlbumDesignData {
  businessId: string;
  source: BusinessAlbumSource;
  elements?: unknown[];
  revision: number;
  title: string;
  archived: boolean;
  configuration: BusinessAlbumConfiguration;
  pageCount: number;
  document: BusinessAlbumDocument | null;
  photos: { id: string; width: number | null; height: number | null; filename: string; previewUrl: string }[];
}
export interface SaveBusinessAlbumDesign { baseRevision: number; document: BusinessAlbumDocument }
