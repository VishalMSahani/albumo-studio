import type { AlbumDocument } from "./document";

type Draft = {
  key: string;
  revision: number;
  document: AlbumDocument;
  updatedAt: number;
};

const lifetime = 48 * 60 * 60 * 1000;
const prefix = "albumo:design-draft:v1:";

export function sameDesignDraft(a: AlbumDocument, b: AlbumDocument) {
  const canonical = (value: unknown): string =>
    JSON.stringify(value, (_key, item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, item[key]]),
          )
        : item,
    );
  return canonical(a) === canonical(b);
}

export function readDesignDraft(scope: string): Draft | null {
  let latest: Draft | null = null;
  try {
    const keys = Object.keys(localStorage).filter((key) =>
      key.startsWith(prefix),
    );
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const draft = JSON.parse(raw) as Omit<Draft, "key">;
        if (
          !Number.isFinite(draft.updatedAt) ||
          Date.now() - draft.updatedAt > lifetime
        ) {
          localStorage.removeItem(key);
        } else if (
          key.startsWith(scope) &&
          Number.isInteger(draft.revision) &&
          draft.document?.cover &&
          Array.isArray(draft.document.pages) &&
          (!latest || draft.updatedAt > latest.updatedAt)
        ) {
          latest = { ...draft, key };
        }
      } catch {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Private browsing or a restrictive browser can disable device recovery.
  }
  return latest;
}

export function designDraftScope(account: string, albumPath: string) {
  return `${prefix}${encodeURIComponent(account)}:${encodeURIComponent(albumPath)}:`;
}

export function storeDesignDraft(
  key: string,
  revision: number,
  document: AlbumDocument,
) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ revision, document, updatedAt: Date.now() }),
    );
    return true;
  } catch {
    return false;
  }
}

export function removeDesignDraft(key: string, updatedAt?: number) {
  try {
    if (updatedAt !== undefined) {
      const raw = localStorage.getItem(key);
      if (!raw || JSON.parse(raw).updatedAt !== updatedAt) return;
    }
    localStorage.removeItem(key);
  } catch {
    // The saved server design remains available.
  }
}
