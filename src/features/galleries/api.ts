import type {
  ChangeGalleryStatus,
  CompleteGalleryUpload,
  CreateGallery,
  CreateGalleryShare,
  CreateGalleryUpload,
  GalleryDetail,
  GalleryList,
  GalleryPhoto,
  GalleryShareResult,
  GalleryStatus,
  GalleryUploadTicket,
  UpdateGallery,
  VersionedGalleryMutation,
} from "../../../../packages/gallery-contracts/index";
import { api } from "@/lib/api-client";

export const galleryRoot = (businessId: string) =>
  `/api/v1/business/${encodeURIComponent(businessId)}/galleries`;
export function createGalleryApi(businessId: string) {
  const root = galleryRoot(businessId);
  const path = (id: string) => `${root}/${encodeURIComponent(id)}`;
  const write = async <T>(
    url: string,
    method: string,
    body: unknown,
    signal: AbortSignal,
  ) =>
    (
      await api.request<T>(url, {
        method,
        body,
        signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      })
    ).data;
  return {
    list: (
      filters: {
        page: number;
        limit: number;
        status: GalleryStatus | "";
        search: string;
      },
      signal: AbortSignal,
    ) => {
      const query = new URLSearchParams({
        page: String(filters.page),
        limit: String(filters.limit),
      });
      if (filters.status) query.set("status", filters.status);
      if (filters.search) query.set("search", filters.search);
      return api.get<GalleryList>(`${root}?${query}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      });
    },
    detail: (id: string, signal: AbortSignal) =>
      api.get<GalleryDetail>(path(id), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      }),
    create: (body: CreateGallery, signal: AbortSignal) =>
      write<GalleryDetail>(root, "POST", body, signal),
    update: (id: string, body: UpdateGallery, signal: AbortSignal) =>
      write<GalleryDetail>(path(id), "PATCH", body, signal),
    status: (id: string, body: ChangeGalleryStatus, signal: AbortSignal) =>
      write<GalleryDetail>(`${path(id)}/status`, "POST", body, signal),
    upload: (id: string, body: CreateGalleryUpload, signal: AbortSignal) =>
      write<GalleryUploadTicket>(`${path(id)}/photos`, "POST", body, signal),
    complete: (
      id: string,
      photoId: string,
      body: CompleteGalleryUpload,
      signal: AbortSignal,
    ) =>
      write<GalleryPhoto>(
        `${path(id)}/photos/${encodeURIComponent(photoId)}/complete`,
        "POST",
        body,
        signal,
      ),
    removePhoto: (
      id: string,
      photoId: string,
      body: VersionedGalleryMutation,
      signal: AbortSignal,
    ) =>
      write<GalleryDetail>(
        `${path(id)}/photos/${encodeURIComponent(photoId)}`,
        "DELETE",
        body,
        signal,
      ),
    share: (id: string, body: CreateGalleryShare, signal: AbortSignal) =>
      write<GalleryShareResult>(`${path(id)}/share`, "POST", body, signal),
    revoke: (id: string, body: VersionedGalleryMutation, signal: AbortSignal) =>
      write<GalleryDetail>(`${path(id)}/share`, "DELETE", body, signal),
  };
}
