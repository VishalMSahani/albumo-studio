export type GalleryStatus = "DRAFT" | "LIVE" | "CLOSED";
export type GalleryPhotoStatus =
  "UPLOADING" | "PROCESSING" | "READY" | "FAILED" | "CANCELLED";
export type GallerySelectionStatus = "DRAFT" | "SUBMITTED";

export interface GallerySummary {
  id: string;
  businessId: string;
  title: string;
  clientName: string;
  status: GalleryStatus;
  version: number;
  photoCount: number;
  readyPhotoCount: number;
  coverThumbnailUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface GalleryPhoto {
  id: string;
  filename: string;
  status: GalleryPhotoStatus;
  width: number | null;
  height: number | null;
  previewUrl: string | null;
  thumbnailUrl: string | null;
  errorCode: string | null;
  createdAt: string;
}
export interface GalleryShare {
  id: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  passwordProtected: boolean;
}
export interface GallerySelection {
  shareId: string;
  version: number;
  status: GallerySelectionStatus;
  photoIds: string[];
  submittedAt: string | null;
}
export interface GalleryDetail {
  gallery: GallerySummary;
  photos: GalleryPhoto[];
  share: GalleryShare | null;
  selections: GallerySelection[];
}
export interface GalleryList {
  galleries: GallerySummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
export interface CreateGallery {
  title: string;
  clientName: string;
  requestId: string;
}
export interface UpdateGallery {
  title: string;
  clientName: string;
  baseVersion: number;
  requestId: string;
}
export interface ChangeGalleryStatus {
  status: "LIVE" | "CLOSED";
  baseVersion: number;
  requestId: string;
}
export interface VersionedGalleryMutation {
  baseVersion: number;
  requestId: string;
}
export interface CreateGalleryUpload {
  filename: string;
  byteSize: number;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  requestId: string;
}
export interface GalleryUploadTicket {
  photo: GalleryPhoto;
  uploadUrl?: string;
  headers?: Record<string, string>;
}
export interface CompleteGalleryUpload {
  requestId: string;
}
// The photographer's browser creates 32 random bytes. Only the hash is stored
// by the backend. Keeping the token in the immutable request also makes a lost
// create-share response safely retryable without persisting plaintext secrets.
export interface CreateGalleryShare extends VersionedGalleryMutation {
  token: string;
  expiresInDays: number;
  password?: string;
}
export interface GalleryShareResult {
  gallery: GallerySummary;
  share: GalleryShare;
}
export interface ClientGallery {
  gallery: {
    id: string;
    title: string;
    studioName: string;
    version: number;
    photoCount: number;
  };
  photos: GalleryPhoto[];
  selection: GallerySelection;
}
export interface SaveGallerySelection {
  photoIds: string[];
  baseVersion: number;
  galleryVersion: number;
  requestId: string;
}
export interface SubmitGallerySelection {
  baseVersion: number;
  galleryVersion: number;
  requestId: string;
}
export interface AdminGallerySummary extends GallerySummary {
  businessName: string;
  businessStatus: "PENDING_SETUP" | "ACTIVE" | "SUSPENDED";
  submittedSelectionCount: number;
}
export interface AdminGalleryList {
  galleries: AdminGallerySummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
export interface AdminGalleryDetail {
  gallery: AdminGallerySummary;
  history: {
    id: string;
    action: string;
    note: string | null;
    createdAt: string;
  }[];
}
