"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { api } from "@/lib/api-client";

type Rendition = "thumbnail" | "preview";
type MediaResult = { id: string; url: string };
type Pending = {
  resolve: (url: string) => void;
  reject: (error: unknown) => void;
};

function createBatcher() {
  const groups = new Map<string, Map<string, Pending>>();
  const entries = new Map<
    string,
    { promise: Promise<string>; until: number }
  >();
  return (source: string, size: Rendition, refresh = false) => {
    const match =
      /^studio-photo:(\/api\/studio\/projects\/[a-f0-9-]{36}\/design\/media)#([a-f0-9-]{36})$/i.exec(
        source,
      );
    if (!match) return Promise.reject(new Error("Invalid photo reference"));
    const [, endpoint, id] = match;
    const group = endpoint + "?size=" + size;
    const key = group + "#" + id;
    const previous = entries.get(key);
    if (
      previous &&
      (previous.until === Infinity || (!refresh && previous.until > Date.now()))
    )
      return previous.promise;
    let batch = groups.get(group);
    if (!batch) {
      const pending = new Map<string, Pending>();
      batch = pending;
      groups.set(group, pending);
      setTimeout(() => {
        groups.delete(group);
        const ids = [...pending.keys()];
        for (let offset = 0; offset < ids.length; offset += 64) {
          const requested = ids.slice(offset, offset + 64);
          void api
            .get<MediaResult[]>(group + "&ids=" + requested.join(","))
            .then((rows) => {
              const urls = new Map(rows.map((row) => [row.id, row.url]));
              for (const id of requested) {
                const url = urls.get(id);
                if (!url) {
                  entries.delete(group + "#" + id);
                  pending.get(id)?.reject(new Error("Photo unavailable"));
                  continue;
                }
                const entry = entries.get(group + "#" + id);
                if (entry) entry.until = Date.now() + 8 * 60_000;
                pending.get(id)?.resolve(url);
              }
            })
            .catch((error) => {
              for (const id of requested) {
                entries.delete(group + "#" + id);
                pending.get(id)?.reject(error);
              }
            });
        }
      }, 24);
    }
    const promise = new Promise<string>((resolve, reject) => {
      batch.set(id, { resolve, reject });
    });
    entries.set(key, { promise, until: Infinity });
    return promise;
  };
}

const DesignMedia = createContext<ReturnType<typeof createBatcher> | null>(
  null,
);

export function DesignMediaProvider({ children }: { children: ReactNode }) {
  const [request] = useState(createBatcher);
  return (
    <DesignMedia.Provider value={request}>{children}</DesignMedia.Provider>
  );
}

export function useDesignMedia() {
  return useContext(DesignMedia);
}
