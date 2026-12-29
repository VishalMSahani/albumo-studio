"use client";
import { Select, SelectItem } from "@/components/base/select/select";
import { FONT_LIBRARY, type FontId } from "./layout-model";
export function FontSelect({
  value,
  onChange,
  disabled,
  label,
  ariaLabel = "Text font",
  className,
  triggerClassName = "min-h-10 rounded-xl",
}: {
  value: FontId;
  onChange: (font: FontId) => void;
  disabled: boolean;
  label?: string;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
}) {
  return (
    <Select
      size="sm"
      label={label}
      aria-label={ariaLabel}
      selectedKey={value}
      isDisabled={disabled}
      className={className}
      triggerClassName={triggerClassName}
      popoverClassName="w-72 max-w-[calc(100vw-32px)]"
      renderValue={
        <span className="truncate">
          {FONT_LIBRARY.find((font) => font.id === value)?.label}
        </span>
      }
      onSelectionChange={(key) => {
        const font = FONT_LIBRARY.find((font) => font.id === key);
        if (font) onChange(font.id);
      }}
    >
      {FONT_LIBRARY.map((font) => (
        <SelectItem key={font.id} id={font.id} textValue={font.label}>
          <span className="flex w-full min-w-0 items-center justify-between gap-3">
            <span className="truncate" style={{ fontFamily: font.family }}>
              {font.label}
            </span>
            <span className="shrink-0 text-caption-1-regular text-text-tertiary">
              {font.group}
            </span>
          </span>
        </SelectItem>
      ))}
    </Select>
  );
}
