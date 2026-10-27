import { api } from "@/lib/api-client";

import type { Configuration, Selection } from "@/features/collection/types";
export const occasions = {
  EVERYDAY: "Everyday moments",
  FAMILY: "Family & friends",
  TRAVEL: "A little adventure",
  CELEBRATION: "A celebration",
  OTHER: "A story of my own",
} as const;
export type Occasion = keyof typeof occasions;
export type StudioProject = {
  id: string;
  title: string;
  occasion: Occasion;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  configuration?: Configuration | null;
  trashedAt?: string | null;
  deleteAfter?: string | null;
  designState?: "SETUP" | "PHOTOS" | "DESIGN" | "READY";
  readyPhotos?: number;
  inCart?: boolean;
  cartNeedsUpdate?: boolean;
  order?: { id: string; status: string } | null;
  coverPreviewUrl?: string | null;
};
export type ProjectList = { items: StudioProject[]; nextCursor: string | null };
export const projects = {
  copy: (
    id: string,
    input: {
      requestId: string;
      baseRevision: number;
      mode: "duplicate" | "reorder";
    },
  ) => api.post<StudioProject>(`/api/studio/projects/${id}/copy`, input),
  configure: (project: StudioProject, selection: Selection) =>
    api.post<StudioProject>(`/api/studio/projects/${project.id}/configure`, {
      baseRevision: project.revision,
      selection,
    }),
  lifecycle: (project: StudioProject, action: "trash" | "restore" | "delete") =>
    api.post<{ action: string; orderFilesRetained: boolean }>(
      `/api/studio/projects/${project.id}/lifecycle`,
      { baseRevision: project.revision, action },
    ),
  list: (
    archived: boolean,
    after?: string,
    signal?: AbortSignal,
    trash = false,
  ) =>
    api.get<ProjectList>(
      `/api/studio/projects?archived=${archived}&trash=${trash}&limit=12${after ? `&after=${encodeURIComponent(after)}` : ""}`,
      signal ? { signal } : {},
    ),
  get: (id: string, signal?: AbortSignal) =>
    api.get<StudioProject>(
      `/api/studio/projects/${encodeURIComponent(id)}`,
      signal ? { signal } : {},
    ),
  create: (input: {
    title: string;
    occasion: Occasion;
    requestId: string;
    selection?: Selection;
  }) => api.post<StudioProject>("/api/studio/projects", input),
  update: (
    id: string,
    input: {
      baseRevision: number;
      title?: string;
      occasion?: Occasion;
      archived?: boolean;
    },
  ) =>
    api.patch<StudioProject>(
      `/api/studio/projects/${encodeURIComponent(id)}`,
      input,
    ),
};
