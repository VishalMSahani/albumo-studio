import type {
  ClientGallery,
  GallerySelection,
  SaveGallerySelection,
  SubmitGallerySelection,
} from "../../../../packages/gallery-contracts/index";
import { API_BASE_URL, ApiError } from "@/lib/api-client";

export const galleryTokenPattern = /^[a-f0-9]{64}$/;
export const galleryIdPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const version = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
function invalid(): never {
  throw new ApiError(
    "The gallery response could not be confirmed. Retry the same request.",
    200,
    "INVALID_RESPONSE",
  );
}
export function validateSelection(
  value: unknown,
  shareId: string,
): GallerySelection {
  if (
    !record(value) ||
    value.shareId !== shareId ||
    !version(value.version) ||
    !["DRAFT", "SUBMITTED"].includes(String(value.status)) ||
    !Array.isArray(value.photoIds) ||
    value.photoIds.length > 500 ||
    value.photoIds.some(
      (id) => typeof id !== "string" || !galleryIdPattern.test(id),
    ) ||
    new Set(value.photoIds).size !== value.photoIds.length ||
    !(value.submittedAt === null || typeof value.submittedAt === "string")
  )
    invalid();
  return value as unknown as GallerySelection;
}
export function safePreviewUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      !url.username &&
      !url.password &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    );
  } catch {
    return false;
  }
}
export function validateClientGallery(
  value: unknown,
  shareId: string,
): ClientGallery {
  if (
    !record(value) ||
    !record(value.gallery) ||
    typeof value.gallery.id !== "string" ||
    !galleryIdPattern.test(value.gallery.id) ||
    typeof value.gallery.title !== "string" ||
    typeof value.gallery.studioName !== "string" ||
    !version(value.gallery.version) ||
    !Array.isArray(value.photos) ||
    value.photos.length > 500
  )
    invalid();
  const photos = value.photos as unknown[];
  const ids = new Set<string>();
  for (const photo of photos) {
    if (
      !record(photo) ||
      typeof photo.id !== "string" ||
      !galleryIdPattern.test(photo.id) ||
      ids.has(photo.id) ||
      typeof photo.filename !== "string" ||
      photo.status !== "READY" ||
      !safePreviewUrl(photo.previewUrl) ||
      !(photo.thumbnailUrl === null || photo.thumbnailUrl === undefined || safePreviewUrl(photo.thumbnailUrl))
    )
      invalid();
    ids.add(photo.id);
  }
  const selection = validateSelection(value.selection, shareId);
  if (selection.photoIds.some((id) => !ids.has(id))) invalid();
  return value as unknown as ClientGallery;
}

// Link-scoped transport: never refresh a user session or send cookies/CSRF.
export function createClientGalleryApi(
  origin: string,
  fetcher: typeof fetch = fetch,
) {
  async function request(
    shareId: string,
    token: string,
    suffix = "",
    body?: unknown,
    method = "GET",
    signal?: AbortSignal,
    password?: string,
  ): Promise<unknown> {
    if (!galleryIdPattern.test(shareId) || !galleryTokenPattern.test(token))
      throw new ApiError(
        "Open the complete gallery link sent by your photographer.",
        403,
        "INVALID_GALLERY_LINK",
      );
    if (!origin)
      throw new ApiError(
        "The gallery service is unavailable. Try again later.",
      );
    let response: Response;
    try {
      response = await fetcher(
        `${origin}/api/v1/client/galleries/${encodeURIComponent(shareId)}${suffix}`,
        {
          method,
          credentials: "omit",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(20_000)])
            : AbortSignal.timeout(20_000),
          headers: {
            Authorization: `GalleryLink ${token}`,
            ...(password ? { "X-Gallery-Password": password } : {}),
            ...(body === undefined
              ? {}
              : { "Content-Type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
      );
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError(
        "We could not connect. Your choices are still on this page. Retry the same request.",
      );
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ApiError(
        "The response could not be confirmed. Retry the same request.",
        response.status,
        "INVALID_RESPONSE",
      );
    }
    if (!response.ok || !record(payload) || payload.success !== true) {
      throw new ApiError(
        record(payload) && typeof payload.error === "string"
          ? payload.error
          : "This gallery could not be opened.",
        response.status,
        record(payload) && typeof payload.code === "string"
          ? payload.code
          : "GALLERY_ERROR",
      );
    }
    return payload.data;
  }
  return {
    async get(shareId: string, token: string, signal?: AbortSignal, password?: string) {
      return validateClientGallery(
        await request(shareId, token, "", undefined, "GET", signal, password),
        shareId,
      );
    },
    async save(
      shareId: string,
      token: string,
      body: SaveGallerySelection,
      signal?: AbortSignal,
      password?: string,
    ) {
      return validateSelection(
        await request(shareId, token, "/selection", body, "PATCH", signal, password),
        shareId,
      );
    },
    async submit(
      shareId: string,
      token: string,
      body: SubmitGallerySelection,
      signal?: AbortSignal,
      password?: string,
    ) {
      return validateSelection(
        await request(
          shareId,
          token,
          "/selection/submit",
          body,
          "POST",
          signal,
          password,
        ),
        shareId,
      );
    },
  };
}
export const clientGalleryApi = createClientGalleryApi(API_BASE_URL);
