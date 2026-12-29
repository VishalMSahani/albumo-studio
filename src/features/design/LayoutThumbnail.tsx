"use client";
import { RiCheckLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { cx } from "@/utils/cx";
import { PageArtwork } from "./PageArtwork";
import { applyLayout, type Layout } from "./layout-model";
import type { AlbumPage } from "./document";
export function LayoutThumbnail({
  layout,
  ratio = 1,
  selected,
  disabled,
  onPress,
}: {
  layout: Layout;
  ratio?: number;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const photos = layout.frames.map((_, i) => ({
    id: `sample-${i}`,
    previewUrl: "/images/layout-landscape.svg",
  }));
  const page = applyLayout(
    {
      id: "sample",
      caption: "",
      layout: "full",
      photos: photos.map((photo) => ({ assetId: photo.id, x: 50, y: 50 })),
    } as AlbumPage,
    layout,
  );
  return (
    <Button
      color="secondary"
      aria-label={`Apply ${layout.name}`}
      aria-pressed={selected}
      isDisabled={disabled}
      onPress={onPress}
      className={cx(
        "h-full! min-h-0! w-full rounded-xl! p-2! text-start! [&_[data-text]]:block! [&_[data-text]]:w-full",
        selected && "border-accent-600! bg-accent-50! ring-1 ring-accent-600",
      )}
    >
      <span
        className="relative block w-full overflow-hidden rounded-lg border border-separator-border bg-background-secondary-default"
        style={{ aspectRatio: ratio }}
        aria-hidden
      >
        <PageArtwork page={page} theme="everyday" photos={photos} />
        {selected && (
          <span className="absolute end-1 top-1 z-50 grid size-5 place-items-center rounded-full bg-accent-600 text-text-white">
            <RiCheckLine className="size-3" />
          </span>
        )}
      </span>
      <span className="mt-2 flex items-start justify-between gap-1">
        <span className="min-w-0 text-caption-1-medium text-text-primary">
          {layout.name}
        </span>
        <span
          className="shrink-0 rounded-md bg-background-secondary-default px-1 text-caption-1-regular text-text-tertiary"
          aria-label={`${photos.length} photos`}
        >
          {photos.length}
        </span>
      </span>
    </Button>
  );
}
