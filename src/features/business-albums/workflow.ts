import type {
  BusinessAlbum,
  CreateBusinessAlbum,
} from "../../../../packages/business-album-contracts/index";
import { ApiError } from "@/lib/api-client";

/** An uncertain creation owns its exact payload until acknowledged or explicitly reviewed. */
export function createAlbumWorkflow(transport: {
  create: (
    body: CreateBusinessAlbum,
    signal?: AbortSignal,
  ) => Promise<BusinessAlbum>;
}) {
  let pending: CreateBusinessAlbum | null = null;
  let running = false;
  return {
    hasPending: () => pending !== null,
    async run(input?: CreateBusinessAlbum, signal?: AbortSignal) {
      if (running) throw new Error("Album creation is already in progress.");
      if (signal?.aborted) throw signal.reason;
      if (pending && input && JSON.stringify(input) !== JSON.stringify(pending))
        throw new Error(
          "Retry the original album request before changing its details.",
        );
      if (!pending && !input)
        throw new Error("There is no album request to retry.");
      pending ??= structuredClone(input!);
      running = true;
      try {
        const result = await transport.create(pending, signal);
        if (signal?.aborted) throw signal.reason;
        pending = null;
        return result;
      } catch (error) {
        const uncertain =
          !(error instanceof ApiError) ||
          error.status === 0 ||
          error.status >= 500 ||
          (error.status >= 200 && error.status < 300);
        if (!uncertain) pending = null;
        throw error;
      } finally {
        running = false;
      }
    },
    reset() {
      if (!running) pending = null;
    },
  };
}

export const PHOTO_LIBRARY_PAGE_SIZE = 24;
export function photoLibraryPage<T extends { filename: string; id: string }>(
  photos: readonly T[],
  query: string,
  unusedOnly: boolean,
  used: ReadonlySet<string>,
  page: number,
) {
  const search = query.trim().toLowerCase();
  const matches = photos.filter(
    (photo) =>
      photo.filename.toLowerCase().includes(search) &&
      (!unusedOnly || !used.has(photo.id)),
  );
  const pages = Math.max(
    1,
    Math.ceil(matches.length / PHOTO_LIBRARY_PAGE_SIZE),
  );
  const current = Math.max(0, Math.min(Math.floor(page), pages - 1));
  return {
    items: matches.slice(
      current * PHOTO_LIBRARY_PAGE_SIZE,
      (current + 1) * PHOTO_LIBRARY_PAGE_SIZE,
    ),
    total: matches.length,
    page: current,
    pages,
  };
}
