"use client";
import { useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Select, SelectItem } from "@/components/base/select/select";
import { TEXT_PRESETS, TEXT_CATEGORIES, type TextPreset } from "./text-presets";
import { fontFamily, THEMES } from "./layout-model";
export function TextStyleLibrary({
  disabled,
  remaining,
  onAdd,
}: {
  disabled: boolean;
  remaining: number;
  onAdd: (preset: TextPreset) => void;
}) {
  const [category, setCategory] = useState("all"),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(8);
  const search = query.trim().toLowerCase();
  const matches = TEXT_PRESETS.filter(
    (preset) =>
      (category === "all" || preset.category === category) &&
      (!search ||
        [preset.name, preset.category, ...preset.lines.map((line) => line.text)]
          .join(" ")
          .toLowerCase()
          .includes(search)),
  );
  return (
    <section className="grid gap-3" aria-label="Text styles">
      <Input
        label="Find a style"
        aria-label="Find a text style"
        value={query}
        onChange={(value) => {
          setQuery(value);
          setLimit(8);
        }}
        placeholder="Search love, travel..."
      />
      <Select
        label="Category"
        aria-label="Text style category"
        size="sm"
        selectedKey={category}
        triggerClassName="min-h-10 rounded-xl"
        onSelectionChange={(key) => {
          setCategory(String(key));
          setLimit(8);
        }}
      >
        <SelectItem id="all" textValue="All styles">
          All styles
        </SelectItem>
        {TEXT_CATEGORIES.map((category) => (
          <SelectItem key={category} id={category} textValue={category}>
            {category}
          </SelectItem>
        ))}
      </Select>
      <div className="flex items-center justify-between gap-2 text-caption-1-medium text-text-secondary">
        <span>Font combinations</span>
        <span className="text-text-tertiary">{matches.length}</span>
      </div>
      <div
        className="grid grid-cols-2 gap-2"
        role="group"
        aria-label="Text style presets"
      >
        {matches.slice(0, limit).map((preset) => (
          <Button
            key={preset.id}
            color="secondary"
            aria-label={`Add ${preset.name} text style`}
            isDisabled={disabled || remaining < preset.lines.length}
            onPress={() => onAdd(preset)}
            className="h-auto! min-h-0! w-full rounded-xl! p-2! [&_[data-text]]:block! [&_[data-text]]:w-full"
          >
            {/* This is an artwork preview; its paper, ink and font sizes are print design values. */}
            <span
              className="flex aspect-square w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-lg p-2"
              style={{
                containerType: "inline-size",
                background: THEMES[0].background,
              }}
              aria-hidden
            >
              {preset.lines.map((line, index) => (
                <span
                  key={index}
                  className="block w-full text-center"
                  style={{
                    fontFamily: fontFamily(line.font),
                    fontSize: `clamp(9px, ${line.fontSize * 0.3}cqw, 22px)`,
                    fontWeight: line.bold ? 700 : 400,
                    fontStyle: line.italic ? "italic" : "normal",
                    lineHeight: 1.2,
                    color: line.color ?? "#3a2e2a",
                    overflowWrap: "anywhere",
                  }}
                >
                  {line.text}
                </span>
              ))}
            </span>
            <span className="mt-2 block text-caption-1-medium text-text-primary">
              {preset.name}
            </span>
          </Button>
        ))}
      </div>
      {!matches.length && (
        <p className="text-body-2-regular text-text-tertiary" role="status">
          No matching styles. Try another search.
        </p>
      )}
      {matches.length > limit && (
        <Button
          color="secondary"
          className="min-h-10! w-full"
          onPress={() => setLimit((value) => value + 8)}
        >
          More styles
        </Button>
      )}
      {remaining < 3 && (
        <p className="text-caption-1-regular text-text-tertiary" role="status">
          {remaining > 0
            ? `${remaining} text ${remaining === 1 ? "box" : "boxes"} available on this page.`
            : "This page has 20 text boxes. Remove one to add more."}
        </p>
      )}
    </section>
  );
}
