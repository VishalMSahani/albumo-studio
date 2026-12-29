"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { ColorWell } from "@/components/base/color-picker/color-picker";
import { Input } from "@/components/base/input/input";
import { Select, SelectItem } from "@/components/base/select/select";
import { api } from "@/lib/api-client";
import { cx } from "@/utils/cx";
import { CoverIcon } from "./CoverArtwork";
import {
  CATALOGUE_COVERS,
  COVER_SYMBOLS,
  CUSTOM_COVER,
  applyCoverTheme,
  type CoverTheme,
  type CoverWrap,
} from "./cover-model";
import type { AlbumDocument, DesignPhoto } from "./document";

const fallbackThemes = [CUSTOM_COVER, ...CATALOGUE_COVERS];
const iconChoices = [
  ...Object.entries(COVER_SYMBOLS).map(([id, glyph]) => ({
    id,
    label:
      id === "none"
        ? "No icon"
        : `${id[0].toUpperCase()}${id.slice(1)} ${glyph}`,
  })),
  ...CATALOGUE_COVERS.filter((theme) => theme.id === theme.icon).map(
    (theme) => ({ id: theme.id, label: theme.title }),
  ),
];
const PAGE_SIZE = 12;

export function CoverPanel({
  cover,
  photos,
  disabled,
  onChange,
  onShowCover,
}: {
  cover: AlbumDocument["cover"];
  photos: DesignPhoto[];
  disabled: boolean;
  onChange: (cover: AlbumDocument["cover"]) => void;
  onShowCover: () => void;
}) {
  const [themes, setThemes] = useState<CoverTheme[]>(fallbackThemes);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [showThemes, setShowThemes] = useState(!cover.wrap);
  useEffect(() => {
    const controller = new AbortController();
    api
      .get<CoverTheme[]>("/api/studio/projects/cover-themes", {
        signal: controller.signal,
      })
      .then((list) => {
        if (!controller.signal.aborted && Array.isArray(list) && list.length)
          setThemes(list);
      })
      .catch(() => {
        /* Bundled catalogue themes remain usable offline. */
      });
    return () => controller.abort();
  }, []);
  const wrap = cover.wrap;
  const categories = [...new Set(themes.map((theme) => theme.category))];
  const needle = query.trim().toLowerCase();
  const matches = themes.filter(
    (theme) =>
      (category === "all" || category === theme.category) &&
      (theme.title.toLowerCase().includes(needle) ||
        theme.category.toLowerCase().includes(needle)),
  );
  const patch = (values: Partial<CoverWrap>) => {
    if (wrap) {
      onChange({ ...cover, wrap: { ...wrap, ...values } });
      onShowCover();
    }
  };
  function apply(theme: CoverTheme) {
    const title = theme.id === CUSTOM_COVER.id ? cover.title : theme.title;
    onChange({
      title,
      photo: cover.photo,
      wrap: applyCoverTheme(theme, title, wrap),
    });
    setShowThemes(false);
    onShowCover();
  }
  function iconField(label: string, field: "icon" | "backIcon", value: string) {
    return (
      <Select
        label={label}
        selectedKey={field === "icon" && wrap?.frontElementId ? "none" : value}
        isDisabled={disabled}
        onSelectionChange={(key) => {
          if (key !== null)
            patch({
              [field]: String(key),
              ...(field === "icon" ? { frontElementId: undefined } : {}),
            });
        }}
      >
        {iconChoices.map((icon) => (
          <SelectItem key={icon.id} id={icon.id} textValue={icon.label}>
            {icon.label}
          </SelectItem>
        ))}
      </Select>
    );
  }
  return (
    <section className="grid gap-4" aria-label="Cover design">
      {wrap && (
        <Button
          color="secondary"
          onPress={() => setShowThemes((value) => !value)}
          aria-expanded={showThemes}
          aria-controls="cover-theme-browser"
        >
          {showThemes ? "Hide themes" : "Change cover theme"}
        </Button>
      )}
      {showThemes && (
        <div id="cover-theme-browser" className="grid gap-3">
          <Input
            label="Find a book theme"
            placeholder="Try Bali, Paris or wedding"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setLimit(PAGE_SIZE);
            }}
          />
          <Select
            label="Collection"
            selectedKey={category}
            onSelectionChange={(key) => {
              setCategory(String(key ?? "all"));
              setLimit(PAGE_SIZE);
            }}
          >
            <SelectItem id="all">All books</SelectItem>
            {categories.map((value) => (
              <SelectItem key={value} id={value}>
                {value}
              </SelectItem>
            ))}
          </Select>
          {!wrap && (
            <p className="text-caption-1-regular text-text-tertiary">
              Applying a theme replaces the current cover layout and moves its
              photo to the back.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2" aria-label="Book themes">
            {matches.slice(0, limit).map((theme) => (
              <Button
                key={theme.id}
                color="secondary"
                isDisabled={disabled}
                aria-pressed={wrap?.themeId === theme.id}
                className={cx(
                  "min-w-0 rounded-xl! p-1.5! [&_[data-text]]:grid [&_[data-text]]:w-full [&_[data-text]]:gap-1",
                  wrap?.themeId === theme.id && "border-accent-600!",
                )}
                onPress={() => apply(theme)}
              >
                <span
                  aria-hidden
                  className="grid aspect-square w-full place-items-center overflow-hidden rounded-md"
                  style={{
                    backgroundColor: theme.background,
                    color: theme.ink,
                  }}
                >
                  <span className="grid size-3/4 place-items-center text-title-2-medium">
                    <CoverIcon icon={theme.icon} />
                  </span>
                </span>
                <span className="text-caption-1-medium">{theme.title}</span>
              </Button>
            ))}
          </div>
          {!matches.length && (
            <p
              role="status"
              className="text-body-2-regular text-text-secondary"
            >
              No matching books.
            </p>
          )}
          {matches.length > limit && (
            <Button
              color="tertiary"
              onPress={() => setLimit((value) => value + PAGE_SIZE)}
            >
              Show more themes
            </Button>
          )}
        </div>
      )}
      {wrap && (
        <>
          <fieldset
            disabled={disabled}
            className="grid min-w-0 gap-3 rounded-xl border border-border-button-default p-3"
          >
            <legend className="px-1 text-body-2-medium text-text-primary">
              Front cover
            </legend>
            {iconField("Front icon", "icon", wrap.icon)}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-caption-1-regular text-text-secondary">
                Cover colour
              </span>
              <ColorWell
                aria-label="Cover colour"
                value={wrap.background}
                showAlpha={false}
                isDisabled={disabled}
                onChange={(value) =>
                  patch({ background: value.toString("hex") })
                }
              />
            </div>
          </fieldset>
          <fieldset
            disabled={disabled}
            className="grid min-w-0 gap-3 rounded-xl border border-border-button-default p-3"
          >
            <legend className="px-1 text-body-2-medium text-text-primary">
              Back cover
            </legend>
            <Select
              label="Back cover artwork"
              selectedKey={cover.photo?.assetId ?? "icon"}
              isDisabled={disabled}
              onSelectionChange={(key) => {
                if (key === null) return;
                const photo =
                  key === "icon"
                    ? null
                    : photos.some((p) => p.id === key)
                      ? { assetId: String(key), x: 50, y: 50 }
                      : cover.photo;
                onChange({
                  ...cover,
                  photo,
                  wrap:
                    key === "icon"
                      ? {
                          ...wrap,
                          backLayout: undefined,
                          backPhotos: undefined,
                        }
                      : wrap,
                });
                onShowCover();
              }}
            >
              <SelectItem id="icon">Use an icon</SelectItem>
              {photos.map((photo, index) => (
                <SelectItem
                  key={photo.id}
                  id={photo.id}
                  textValue={`Photo ${index + 1}: ${photo.filename}`}
                >
                  {index + 1}. {photo.filename}
                </SelectItem>
              ))}
            </Select>
            {!cover.photo && iconField("Back icon", "backIcon", wrap.backIcon)}
          </fieldset>
        </>
      )}
    </section>
  );
}
