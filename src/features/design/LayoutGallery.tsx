"use client";
import { useState } from "react";
import { Select, SelectItem } from "@/components/base/select/select";
import {
  ScrollFade,
  useScrollFade,
} from "@/components/foundations/scroll-fade/scroll-fade";
import { LAYOUTS, type Layout } from "./layout-model";
import { LayoutThumbnail } from "./LayoutThumbnail";
export function LayoutGallery({
  current,
  ratio,
  cover,
  disabled,
  onSelect,
}: {
  current: string;
  ratio: number;
  cover: boolean;
  disabled: boolean;
  onSelect: (layout: Layout) => void;
}) {
  const [count, setCount] = useState("all");
  const fade = useScrollFade();
  const layouts = LAYOUTS.filter((layout) =>
    cover
      ? layout.id === "full"
      : count === "all" || layout.frames.length === Number(count),
  );
  return (
    <div className="grid gap-3">
      {!cover && (
        <Select
          size="sm"
          aria-label="Photos per layout"
          selectedKey={count}
          onSelectionChange={(key) => {
            setCount(String(key));
            fade.reset();
          }}
        >
          <SelectItem id="all" textValue="All layouts">
            All layouts
          </SelectItem>
          {Array.from({ length: 12 }, (_, i) => (
            <SelectItem
              key={i + 1}
              id={String(i + 1)}
              textValue={`${i + 1} photos`}
            >
              {i + 1} {i === 0 ? "photo" : "photos"}
            </SelectItem>
          ))}
        </Select>
      )}
      <div className="relative min-h-0">
        <div
          key={count}
          onScroll={fade.onScroll}
          className="grid max-h-[min(48vh,24rem)] grid-cols-2 gap-3 overflow-y-auto overscroll-contain p-1"
          role="group"
          aria-label="Choose quick page layout"
        >
          {layouts.map((layout) => (
            <LayoutThumbnail
              key={layout.id}
              layout={layout}
              ratio={ratio}
              selected={current === layout.id}
              disabled={disabled}
              onPress={() => onSelect(layout)}
            />
          ))}
        </div>
        <ScrollFade progress={fade.progress} />
      </div>
    </div>
  );
}
