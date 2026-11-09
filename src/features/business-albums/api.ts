import type {
  BusinessAlbum,
  BusinessAlbumList,
  BusinessAlbumSelectionContext,
  CreateBusinessAlbum,
} from "../../../../packages/business-album-contracts/index";
import { api, ApiError } from "@/lib/api-client";

export const albumIdPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function validateAlbum(
  value: BusinessAlbum,
  businessId: string,
): BusinessAlbum {
  if (
    !value ||
    !albumIdPattern.test(value.id) ||
    value.businessId !== businessId ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    !value.source ||
    !albumIdPattern.test(value.source.galleryId) ||
    !albumIdPattern.test(value.source.shareId) ||
    !Number.isSafeInteger(value.source.selectionVersion) ||
    value.source.selectionVersion < 1 ||
    !Number.isSafeInteger(value.source.photoCount) ||
    value.source.photoCount < 1 ||
    !value.configuration
  ) {
    throw new ApiError(
      "The business album response could not be confirmed. Retry the same request.",
      200,
      "INVALID_RESPONSE",
    );
  }
  return value;
}
export function albumHref(id: string, businessId: string, preview = false) {
  return `/business/albums/${encodeURIComponent(id)}/edit?businessId=${encodeURIComponent(businessId)}${preview ? "&preview=1" : ""}`;
}
export function createBusinessAlbumApi(businessId: string, transport = api) {
  const root = `/api/v1/business/${encodeURIComponent(businessId)}/albums`;
  const write = async <T>(
    path: string,
    method: "POST" | "PATCH",
    body: unknown,
    signal?: AbortSignal,
  ) =>
    (
      await transport.request<T>(path, {
        method,
        body,
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
          : AbortSignal.timeout(20_000),
      })
    ).data;
  return {
    async list(
      filters: {
        archived?: boolean;
        after?: string;
        galleryId?: string;
        shareId?: string;
      } = {},
      signal?: AbortSignal,
    ): Promise<BusinessAlbumList> {
      const params = new URLSearchParams({
        archived: String(filters.archived ?? false),
        limit: "12",
      });
      for (const key of ["after", "galleryId", "shareId"] as const)
        if (filters[key]) params.set(key, filters[key]!);
      const result = await transport.get<BusinessAlbumList>(
        `${root}?${params}`,
        { signal },
      );
      if (
        !result ||
        !Array.isArray(result.items) ||
        result.items.length > 12 ||
        (result.nextCursor !== null && !albumIdPattern.test(result.nextCursor))
      )
        throw new ApiError(
          "The album list could not be confirmed. Try loading it again.",
          200,
          "INVALID_RESPONSE",
        );
      return {
        ...result,
        items: result.items.map((value) => validateAlbum(value, businessId)),
      };
    },
    async selectionContext(
      galleryId: string,
      shareId: string,
      signal?: AbortSignal,
    ) {
      const params = new URLSearchParams({ galleryId, shareId });
      const result = await transport.get<BusinessAlbumSelectionContext>(
        `${root}/selection-context?${params}`,
        { signal },
      );
      if (
        !result ||
        result.gallery?.id !== galleryId ||
        result.gallery.businessId !== businessId ||
        result.selection?.shareId !== shareId ||
        !Array.isArray(result.selection.photoIds) ||
        result.selection.photoIds.length > 500 ||
        result.selection.photoIds.some((id) => !albumIdPattern.test(id)) ||
        !Number.isSafeInteger(result.selection.version) ||
        result.selection.version < 1
      )
        throw new ApiError(
          "The client selection could not be confirmed.",
          200,
          "INVALID_RESPONSE",
        );
      return result;
    },
    async create(body: CreateBusinessAlbum, signal?: AbortSignal) {
      const value = validateAlbum(
        await write<BusinessAlbum>(root, "POST", body, signal),
        businessId,
      );
      if (
        value.source.galleryId !== body.source.galleryId ||
        value.source.shareId !== body.source.shareId ||
        value.source.selectionVersion !== body.source.selectionVersion
      )
        throw new ApiError(
          "The album did not confirm the chosen client selection. Retry the same request.",
          200,
          "INVALID_RESPONSE",
        );
      return value;
    },
    async archive(
      album: BusinessAlbum,
      archived: boolean,
      signal?: AbortSignal,
    ) {
      const value = validateAlbum(
        await write<BusinessAlbum>(
          `${root}/${encodeURIComponent(album.id)}`,
          "PATCH",
          { baseRevision: album.revision, archived },
          signal,
        ),
        businessId,
      );
      if (value.id !== album.id)
        throw new ApiError(
          "The updated album could not be confirmed.",
          200,
          "INVALID_RESPONSE",
        );
      return value;
    },
  };
}
