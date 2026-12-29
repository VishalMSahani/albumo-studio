"use client";
import { useEffect, useState } from "react";
import { RiShuffleLine, RiLockLine, RiLockUnlockLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Textarea } from "@/components/base/textarea/textarea";
import { Input } from "@/components/base/input/input";
import { Select, SelectItem } from "@/components/base/select/select";
import { api } from "@/lib/api-client";
import { LibraryTile, type LibraryPointerDrop } from "./LibraryTile";
import { PrivatePhoto } from "../collection/PrivatePhoto";
import { LayoutThumbnail } from "./LayoutThumbnail";
import {
  applyLayout,
  LAYOUTS,
  THEMES,
  recommendLayouts,
  pageFrames,
  type Layout,
  type LayoutFields,
} from "./layout-model";
import type { AlbumDocument, DesignPhoto, StudioElement } from "./document";
import type { ObjectSelection } from "./CanvasObjects";
const action = "min-h-11! px-3! text-body-2-medium!";
export function LayoutPanel({
  doc,
  active,
  photos,
  ratio,
  disabled,
  onChange,
}: {
  doc: AlbumDocument;
  active: number;
  photos: DesignPhoto[];
  ratio: number;
  disabled: boolean;
  onChange: (doc: AlbumDocument) => void;
}) {
  const [count, setCount] = useState("recommended"),
    [scope, setScope] = useState("page"),
    [custom, setCustom] = useState<Layout[]>([]),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    [customCursor, setCustomCursor] = useState<string | null>(null),
    [nextCustom, setNextCustom] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api
      .get<{ items: StudioElement[]; nextCursor: string | null }>(
        "/api/studio/projects/library?kind=LAYOUT" +
          (customCursor ? "&after=" + customCursor : ""),
        { signal: controller.signal },
      )
      .then((v) => {
        if (controller.signal.aborted) return;
        setNextCustom(v.nextCursor);
        const incoming = v.items
          .filter((a) => a.definition)
          .map((a) => ({
            id: a.id,
            name: a.name,
            group: a.definition?.group || "Editorial",
            frames: a.definition!.frames,
            ...(a.definition?.textBlocks
              ? { textBlocks: a.definition.textBlocks }
              : {}),
          }));
        setCustom((old) => (customCursor ? [...old, ...incoming] : incoming));
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [retry, customCursor]);
  const page = active < 0 ? null : doc.pages[active];
  const current =
    page?.photos.flatMap((p) => photos.find((a) => a.id === p.assetId) || []) ||
    photos.slice(0, 1);
  const layouts =
    count === "recommended"
      ? [...recommendLayouts(current, ratio).slice(0, 6), ...custom]
      : [...LAYOUTS, ...custom].filter(
          (l) => count === "all" || l.frames.length === Number(count),
        );
  function apply(layout: Layout) {
    if (disabled) return;
    if (active < 0) {
      const frame = layout.frames[0]!;
      const margin = doc.cover.appearance?.margin ?? 6;
      onChange({
        ...doc,
        cover: {
          ...doc.cover,
          frames: [
            {
              ...frame,
              x: margin + (frame.x * (100 - 2 * margin)) / 100,
              y: margin + (frame.y * (68 - margin)) / 100,
              width: (frame.width * (100 - 2 * margin)) / 100,
              height: (frame.height * (68 - margin)) / 100,
            },
          ],
          layoutName: layout.name,
        },
      });
      return;
    }
    const spreadStart = Math.floor(active / 2) * 2;
    onChange({
      ...doc,
      pages: doc.pages.map((p, i) => {
        if (
          p.locked ||
          !(
            scope === "album" ||
            (scope === "spread" &&
              (i === spreadStart || i === spreadStart + 1)) ||
            i === active
          )
        )
          return p;
        return applyLayout(p, layout);
      }),
    });
  }
  return (
    <section className="grid gap-4" aria-label="Choose a layout">
      <div className="grid gap-3 rounded-2xl border border-border-button-default bg-background-secondary-default p-3">
        <div className="grid gap-2">
          <label className="grid gap-2 text-body-2-medium text-text-secondary">
            Theme
            <Select
              aria-label="Theme"
              triggerClassName="min-h-11 rounded-xl border border-border-button-default bg-background-primary-default px-3 text-body-regular"
              selectedKey={doc.template}
              isDisabled={disabled}
              onSelectionChange={(key) => {
                const theme = THEMES.find((t) => t.id === String(key))!;
                onChange({
                  ...doc,
                  template: theme.id,
                  cover: doc.cover.locked
                    ? doc.cover
                    : {
                        ...doc.cover,
                        background: theme.background,
                        appearance: {
                          ...doc.cover.appearance,
                          font: theme.font,
                        },
                      },
                  pages: doc.pages.map((p) =>
                    p.locked
                      ? p
                      : {
                          ...p,
                          background: theme.background,
                          appearance: { ...p.appearance, font: theme.font },
                        },
                  ),
                });
              }}
            >
              {THEMES.map((t) => (
                <SelectItem key={t.id} id={t.id} textValue={t.name}>
                  {t.name}
                </SelectItem>
              ))}
            </Select>
          </label>
        </div>
        <label className="grid gap-2 text-body-2-medium text-text-secondary">
          Photos per page
          <Select
            aria-label="Photos per page"
            triggerClassName="min-h-11 rounded-xl border border-border-button-default bg-background-primary-default px-3 text-body-regular"
            selectedKey={count}
            onSelectionChange={(key) => setCount(String(key))}
          >
            <SelectItem id="recommended">Suggested for your photos</SelectItem>
            <SelectItem id="all">All layouts</SelectItem>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
              <SelectItem
                key={n}
                id={String(n)}
                textValue={`${n} ${n === 1 ? "photo" : "photos"}`}
              >
                {n} {n === 1 ? "photo" : "photos"}
              </SelectItem>
            ))}
          </Select>
        </label>
      </div>
      {page && (
        <details className="rounded-2xl border border-border-button-default px-3 py-2">
          <summary className="cursor-pointer py-1 text-body-2-medium text-text-secondary">
            Page options
          </summary>
          <div className="grid gap-3 pt-3">
            {" "}
            {page && (
              <label className="grid gap-2 text-body-2-medium text-text-secondary">
                Apply to
                <Select
                  aria-label="Apply layout to"
                  selectedKey={scope}
                  onSelectionChange={(key) => setScope(String(key))}
                  triggerClassName="min-h-11 rounded-xl border border-border-button-default bg-background-primary-default px-3 text-body-regular"
                >
                  <SelectItem id="page">This page</SelectItem>
                  <SelectItem id="spread">This spread</SelectItem>
                  <SelectItem id="album">All unlocked pages</SelectItem>
                </Select>
              </label>
            )}
            {page && (
              <div className="flex flex-wrap gap-2">
                <Button
                  className={action}
                  color="secondary"
                  aria-pressed={!!page.locked}
                  isDisabled={disabled}
                  onPress={() =>
                    onChange({
                      ...doc,
                      pages: doc.pages.map((p, i) =>
                        i === active ? { ...p, locked: !p.locked } : p,
                      ),
                    })
                  }
                >
                  {page.locked ? (
                    <RiLockLine className="inline size-4" />
                  ) : (
                    <RiLockUnlockLine className="inline size-4" />
                  )}{" "}
                  {page.locked ? "Unlock page" : "Lock page"}
                </Button>
                <Button
                  className={action}
                  color="tertiary"
                  isDisabled={disabled || page.locked}
                  onPress={() => {
                    const options = layouts.filter(
                      (l) => l.frames.length === pageFrames(page).length,
                    );
                    const current = options.findIndex(
                      (l) => l.id === page.layout || l.name === page.layoutName,
                    );
                    const next = options[(current + 1) % options.length];
                    if (next) apply(next);
                  }}
                >
                  <RiShuffleLine className="inline size-4" /> Try another
                </Button>
              </div>
            )}
            {page?.locked && (
              <p className="text-body-2-regular text-text-secondary">
                This page is locked. Unlock it to make changes.
              </p>
            )}
          </div>
        </details>
      )}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-body-2-medium text-text-primary">Page layouts</h3>
        <span className="text-caption-1-regular text-text-tertiary">
          {layouts.filter((l) => active >= 0 || l.frames.length === 1).length}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {layouts
          .filter((l) => active >= 0 || l.frames.length === 1)
          .map((layout) => (
            <LayoutThumbnail
              key={layout.id}
              layout={layout}
              ratio={ratio}
              selected={
                !!(active < 0
                  ? doc.cover.layoutName === layout.name
                  : page?.layout === layout.id ||
                    page?.layoutName === layout.name)
              }
              disabled={disabled || !!page?.locked}
              onPress={() => apply(layout)}
            />
          ))}
      </div>
      <p className="text-caption-1-regular text-text-tertiary">
        Photos removed from a layout stay in your library.
      </p>
      {nextCustom && (
        <Button
          color="secondary"
          className={action}
          onPress={() => setCustomCursor(nextCustom)}
        >
          More custom layouts
        </Button>
      )}
      {failed && (
        <Button
          className={action}
          color="tertiary"
          onPress={() => setRetry((n) => n + 1)}
        >
          Retry custom layouts
        </Button>
      )}
    </section>
  );
}
export function ElementsPanel({
  disabled,
  onAdd,
  onAsset,
  onTouchDrag,
}: {
  disabled: boolean;
  onAdd: (asset: StudioElement) => void;
  onAsset: (asset: StudioElement) => void;
  onTouchDrag: LibraryPointerDrop;
}) {
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [items, setItems] = useState<StudioElement[]>([]),
    [categories, setCategories] = useState<string[]>([]),
    [after, setAfter] = useState<string | null>(null),
    [cursor, setCursor] = useState<string | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setBusy(true);
      const params = new URLSearchParams({ kind: "ELEMENT", search: query });
      if (category) params.set("category", category);
      if (cursor) params.set("after", cursor);
      api
        .get<{
          items: StudioElement[];
          nextCursor: string | null;
          categories: string[];
        }>("/api/studio/projects/library?" + params, {
          signal: controller.signal,
        })
        .then((v) => {
          if (controller.signal.aborted) return;
          setItems((old) => (cursor ? [...old, ...v.items] : v.items));
          setCategories(v.categories);
          setAfter(v.nextCursor);
          setError("");
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setError("Elements could not be loaded. Please try again.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, category, cursor, retry]);
  return (
    <section className="grid gap-4" aria-label="Studio elements">
      <div className="grid gap-3 rounded-2xl border border-border-button-default bg-background-secondary-default p-3">
        <Input
          label="Find an element"
          value={query}
          onChange={(v) => {
            setQuery(v);
            setCursor(null);
          }}
          placeholder="Search places, flowers..."
        />
        <label className="grid gap-2 text-body-2-medium text-text-secondary">
          Category
          <Select
            aria-label="Element category"
            selectedKey={category || "all"}
            onSelectionChange={(key) => {
              setCategory(key === "all" ? "" : String(key));
              setCursor(null);
            }}
            triggerClassName="min-h-11 rounded-xl border border-border-button-default bg-background-primary-default px-3 text-body-regular"
          >
            <SelectItem id="all">All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} id={c} textValue={c}>
                {c}
              </SelectItem>
            ))}
          </Select>
        </label>
      </div>
      {error && (
        <div
          role="alert"
          className="grid gap-2 text-body-2-regular text-text-error-primary"
        >
          {error}
          <Button color="secondary" onPress={() => setRetry((n) => n + 1)}>
            Try again
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {items.map((asset) => (
          <LibraryTile
            key={asset.id}
            item={{ kind: "element", id: asset.id }}
            disabled={disabled}
            onTouchDrag={onTouchDrag}
            onStart={() => onAsset(asset)}
            className="relative"
            draggable={!disabled}
            onDragStart={(event) => {
              onAsset(asset);
              event.dataTransfer.effectAllowed = "copy";
              event.dataTransfer.setData(
                "application/albumo-element",
                asset.id,
              );
            }}
          >
            <Button
              color="secondary"
              isDisabled={disabled}
              aria-label={`Add ${asset.name} element`}
              className="w-full h-auto! min-h-0! rounded-xl! p-2! [&_[data-text]]:block! [&_[data-text]]:w-full"
              onPress={() => {
                onAsset(asset);
                onAdd(asset);
              }}
            >
              <PrivatePhoto
                src={asset.previewUrl || ""}
                alt={asset.name}
                loading="lazy"
                draggable={false}
                className="aspect-square w-full object-contain p-2"
              />
              <span className="mt-2 block text-caption-1-medium text-text-primary">
                {asset.name}
              </span>
            </Button>
          </LibraryTile>
        ))}
      </div>
      {busy && (
        <p role="status" className="text-body-2-regular text-text-secondary">
          Loading elements...
        </p>
      )}
      {!busy && !items.length && !error && (
        <p className="text-body-2-regular text-text-secondary">
          {query || category
            ? "No matching elements."
            : "No elements available yet."}
        </p>
      )}
      {after && (
        <Button
          color="secondary"
          isLoading={busy}
          onPress={() => setCursor(after)}
        >
          More elements
        </Button>
      )}
    </section>
  );
}
export function ObjectPanel({
  page,
  selection,
  disabled,
  onPatch,
}: {
  page: LayoutFields;
  selection: ObjectSelection | null;
  disabled: boolean;
  onPatch: (patch: LayoutFields) => void;
}) {
  const text =
    selection?.kind === "text"
      ? page.textBlocks?.find((t) => t.id === selection.id)
      : undefined;
  if (!text) return null;
  return (
    <div data-studio-text-editor>
      <Textarea
        label="Text"
        value={text.text}
        maxLength={1500}
        rows={4}
        resize="vertical"
        isDisabled={disabled}
        onChange={(value) =>
          onPatch({
            textBlocks: page.textBlocks?.map((t) =>
              t.id === text.id ? { ...t, text: value } : t,
            ),
          })
        }
      />
    </div>
  );
}
