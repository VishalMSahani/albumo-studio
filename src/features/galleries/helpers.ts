import type {
  GalleryDetail,
  GalleryPhoto,
  GallerySelection,
  GallerySummary,
} from "../../../../packages/gallery-contracts/index";

export const MAX_GALLERY_PHOTOS = 500;
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export function validateGalleryFields(title: string, clientName: string) {
  if (!title.trim() || title.trim().length > 200)
    return "Enter a gallery title between 1 and 200 characters.";
  if (!clientName.trim() || clientName.trim().length > 200)
    return "Enter a client name between 1 and 200 characters.";
  return "";
}
export function validateGalleryFile(
  file: Pick<File, "type" | "size" | "name">,
) {
  if (!PHOTO_TYPES.some((type) => type === file.type))
    return `${file.name}: choose a JPEG, PNG or WebP image.`;
  if (file.size <= 0 || file.size > MAX_PHOTO_BYTES)
    return `${file.name}: each photo must be nonempty and at most 15 MB.`;
  return "";
}
export function metadataBaseVersion(
  baseline: GallerySummary,
  latest: GallerySummary,
) {
  return baseline.title === latest.title &&
    baseline.clientName === latest.clientName
    ? latest.version
    : baseline.version;
}
export function eligiblePhotos(photos: GalleryPhoto[]) {
  return photos.filter((photo) => photo.status !== "CANCELLED");
}
export function canPublish(detail: GalleryDetail) {
  const photos = eligiblePhotos(detail.photos);
  return (
    detail.gallery.status === "DRAFT" &&
    photos.length > 0 &&
    photos.length <= MAX_GALLERY_PHOTOS &&
    photos.every((photo) => photo.status === "READY")
  );
}
export function selectedPhotoIds(selections: GallerySelection[], shareId = "") {
  return new Set(
    selections
      .filter((selection) => !shareId || selection.shareId === shareId)
      .flatMap((selection) => selection.photoIds),
  );
}
export function privateShareToken(
  random: Pick<Crypto, "getRandomValues"> = crypto,
) {
  const bytes = random.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}
export function privateShareUrl(
  origin: string,
  shareId: string,
  token: string,
) {
  if (!/^[a-f0-9]{64}$/.test(token))
    throw new Error("A secure client link could not be generated.");
  const base = new URL(origin);
  if (
    base.username ||
    base.password ||
    (base.protocol !== "https:" &&
      !(
        base.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
      ))
  )
    throw new Error("Client links require a secure Studio origin.");
  return `${base.origin}/g/${encodeURIComponent(shareId)}#${token}`;
}
export function controlledImageUrl(value: string | null) {
  const safe = privateUploadUrl(value);
  if (safe && /\/(?:originals?)(?:[./]|$)/i.test(new URL(safe).pathname))
    return null;
  return safe;
}
export function privateUploadUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return null;
    if (
      url.protocol === "https:" ||
      (process.env.NODE_ENV !== "production" &&
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
      return url.href;
  } catch {
    /* An invalid URL is never rendered or fetched. */
  }
  return null;
}
export function galleryDate(value: string | null) {
  if (!value) return "Not submitted";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
