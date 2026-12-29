import type {
  ClientGallery,
  GallerySelection,
  SaveGallerySelection,
  SubmitGallerySelection,
} from "../../../../packages/gallery-contracts/index";
import { ApiError } from "@/lib/api-client";
import { clientGalleryApi } from "./api";

type Kind = "save" | "submit";
type Client = Pick<typeof clientGalleryApi, "save" | "submit">;
type Operation = {
  fingerprint: string;
  shareId: string;
  token: string;
  galleryVersion: number;
  kind: Kind;
  selection: GallerySelection;
  save?: SaveGallerySelection;
  submit?: SubmitGallerySelection;
};
export const orderedPhotoIds = (ids: string[]) => [...new Set(ids)].sort();
export const samePhotoIds = (first: string[], second: string[]) =>
  JSON.stringify(orderedPhotoIds(first)) ===
  JSON.stringify(orderedPhotoIds(second));

export function createSelectionWorkflow(
  client: Client = clientGalleryApi,
  requestId: () => string = () => crypto.randomUUID(),
) {
  let operation: Operation | null = null;
  let acknowledged: GallerySelection | null = null;
  return {
    reset() {
      operation = null;
      acknowledged = null;
    },
    acknowledged() {
      return acknowledged;
    },
    async run(
      kind: Kind,
      shareId: string,
      token: string,
      snapshot: ClientGallery,
      ids: string[],
      signal?: AbortSignal,
      password?: string,
    ) {
      const photoIds = orderedPhotoIds(ids);
      const fingerprint = JSON.stringify([kind, shareId, token, photoIds]);
      if (operation && operation.fingerprint !== fingerprint)
        throw new ApiError(
          "Resolve the pending selection request before changing your choices.",
          409,
          "PENDING_SELECTION_WRITE",
        );
      if (!operation) {
        if (snapshot.selection.status === "SUBMITTED")
          throw new ApiError(
            "This selection has already been submitted.",
            409,
            "SELECTION_SUBMITTED",
          );
        if (
          photoIds.some(
            (id) =>
              !snapshot.photos.some(
                (photo) => photo.id === id && photo.status === "READY",
              ),
          )
        )
          throw new ApiError(
            "Reload the gallery before selecting these photos.",
            422,
            "INVALID_PHOTO_SELECTION",
          );
        if (kind === "submit" && !photoIds.length)
          throw new ApiError(
            "Select at least one photo before submitting.",
            422,
            "EMPTY_SELECTION",
          );
        operation = {
          fingerprint,
          shareId,
          token,
          kind,
          galleryVersion: snapshot.gallery.version,
          selection: snapshot.selection,
          ...(samePhotoIds(photoIds, snapshot.selection.photoIds)
            ? {}
            : {
                save: {
                  photoIds,
                  baseVersion: snapshot.selection.version,
                  galleryVersion: snapshot.gallery.version,
                  requestId: requestId(),
                },
              }),
        };
      }
      const current = operation;
      try {
        signal?.throwIfAborted();
        if (current.save) {
          const saved = await client.save(
            current.shareId,
            current.token,
            current.save,
            signal,
            password,
          );
          signal?.throwIfAborted();
          if (
            !samePhotoIds(saved.photoIds, photoIds) ||
            saved.status !== "DRAFT"
          )
            throw new ApiError(
              "Your saved selection could not be confirmed. Retry the same request.",
              200,
              "INVALID_RESPONSE",
            );
          current.selection = saved;
          acknowledged = saved;
          current.save = undefined;
        }
        if (current.kind === "submit") {
          current.submit ??= {
            baseVersion: current.selection.version,
            galleryVersion: current.galleryVersion,
            requestId: requestId(),
          };
          const submitted = await client.submit(
            current.shareId,
            current.token,
            current.submit,
            signal,
            password,
          );
          signal?.throwIfAborted();
          if (
            submitted.status !== "SUBMITTED" ||
            !samePhotoIds(submitted.photoIds, photoIds)
          )
            throw new ApiError(
              "Submission could not be confirmed. Retry the same request.",
              200,
              "INVALID_RESPONSE",
            );
          current.selection = submitted;
          acknowledged = submitted;
        }
        operation = null;
        return current.selection;
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500
        )
          operation = null;
        throw error;
      }
    },
  };
}
