"use client";
import { useState, type ReactNode } from "react";
import {
  RiEditLine,
  RiBold,
  RiItalic,
  RiUnderline,
  RiStrikethrough,
  RiAlignLeft,
  RiAlignCenter,
  RiAlignRight,
  RiSubtractLine,
  RiAddLine,
  RiDeleteBinLine,
  RiFileCopyLine,
  RiInformationLine,
} from "@remixicon/react";
import { IconButton } from "@/components/base/buttons/icon-button";
import { Input } from "@/components/base/input/input";
import { ColorWell } from "@/components/base/color-picker/color-picker";
import { cx } from "@/utils/cx";
import { FontSelect } from "./FontSelect";
import type { CoverTextFormat } from "./cover-model";
import type { DesignActions } from "./object-commands";
export function TextFormatToolbar({
  text,
  disabled,
  onChange,
  actions,
  position,
  onEdit,
  pageActions,
  end,
  size = { unit: "pt", min: 8, max: 96, step: 1 },
  label = "Text formatting",
}: {
  onEdit?: () => void;
  pageActions?: ReactNode;
  end?: ReactNode;
  label?: string;
  size?: { unit: string; min: number; max: number; step: number };
  position?: ReactNode;
  text: CoverTextFormat;
  disabled: boolean;
  onChange: (patch: Partial<CoverTextFormat>) => void;
  actions?: DesignActions;
}) {
  const button = "size-8 2xl:size-9";
  const [sizeDraft, setSizeDraft] = useState<string | null>(null);
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="flex shrink-0 flex-wrap items-center gap-1 border-b border-separator-border bg-background-primary-default px-2 py-1.5 2xl:px-3 2xl:py-2"
    >
      <IconButton
        icon={RiEditLine}
        className={button}
        aria-label="Edit selected text"
        title="Edit text"
        disabled={disabled || !(onEdit || actions?.can("edit"))}
        onClick={onEdit ?? (() => actions?.run("edit"))}
      />
      {position}
      <FontSelect
        value={text.font}
        disabled={disabled}
        onChange={(font) => onChange({ font })}
        className="w-28 shrink-0 @min-[58rem]:w-36 2xl:w-44"
        triggerClassName="min-h-8 2xl:min-h-9"
      />
      <div
        className="flex items-center gap-1"
        role="group"
        aria-label="Font size"
      >
        <IconButton
          className={button}
          icon={RiSubtractLine}
          aria-label="Decrease font size"
          title="Decrease font size"
          disabled={disabled || text.fontSize <= size.min}
          onClick={() =>
            onChange({
              fontSize: Math.max(size.min, text.fontSize - size.step),
            })
          }
        />
        <Input
          label={`Font size (${size.unit})`}
          aria-label={`Font size (${size.unit})`}
          type="number"
          min={size.min}
          max={size.max}
          value={sizeDraft ?? String(text.fontSize)}
          onChange={(value) => {
            setSizeDraft(value);
            const fontSize = Number(value);
            if (
              Number.isFinite(fontSize) &&
              fontSize >= size.min &&
              fontSize <= size.max
            )
              onChange({ fontSize });
          }}
          onBlur={() => {
            if (sizeDraft !== null && sizeDraft.trim()) {
              const value = Number(sizeDraft);
              if (Number.isFinite(value)) {
                const fontSize = Math.max(size.min, Math.min(size.max, value));
                if (fontSize !== text.fontSize) onChange({ fontSize });
              }
            }
            setSizeDraft(null);
          }}
          isDisabled={disabled}
          className="w-12! gap-0! 2xl:w-14! [&>label]:sr-only"
          inputClassName="min-h-8! px-1! py-1! text-center 2xl:min-h-9!"
        />
        <IconButton
          className={button}
          icon={RiAddLine}
          aria-label="Increase font size"
          title="Increase font size"
          disabled={disabled || text.fontSize >= size.max}
          onClick={() =>
            onChange({
              fontSize: Math.min(size.max, text.fontSize + size.step),
            })
          }
        />
      </div>
      <ColorWell
        aria-label="Text colour"
        value={text.color}
        isDisabled={disabled}
        showAlpha={false}
        onChange={(value) => {
          if (!disabled) onChange({ color: value.toString("hex") });
        }}
        wellClassName="mx-1 size-8"
        swatches={[
          "#252525",
          "#ffffff",
          "#c23e65",
          "#42685b",
          "#365985",
          "#a96936",
        ]}
      />
      {(
        [
          { field: "bold", label: "Bold", icon: RiBold, key: "B" },
          { field: "italic", label: "Italic", icon: RiItalic, key: "I" },
          {
            field: "underline",
            label: "Underline",
            icon: RiUnderline,
            key: "U",
          },
          {
            field: "strikethrough",
            label: "Strikethrough",
            icon: RiStrikethrough,
            key: "",
          },
        ] as const
      ).map(({ field, label, icon, key }) => (
        <IconButton
          key={field}
          className={cx(
            button,
            text[field] && "border-accent-600 bg-accent-50 text-accent-700",
          )}
          icon={icon}
          aria-label={label}
          title={key && actions ? `${label} (Ctrl+${key})` : label}
          aria-pressed={!!text[field]}
          disabled={disabled}
          onClick={() => onChange({ [field]: !text[field] })}
        />
      ))}
      <div
        className="flex items-center gap-1 border-s border-separator-border ps-1"
        role="group"
        aria-label="Text alignment"
      >
        {(
          [
            { align: "left", label: "Align left", icon: RiAlignLeft },
            { align: "center", label: "Align centre", icon: RiAlignCenter },
            { align: "right", label: "Align right", icon: RiAlignRight },
          ] as const
        ).map(({ align, label, icon }) => (
          <IconButton
            key={align}
            className={cx(
              button,
              text.align === align &&
                "border-accent-600 bg-accent-50 text-accent-700",
            )}
            icon={icon}
            aria-label={label}
            title={label}
            aria-pressed={text.align === align}
            disabled={disabled}
            onClick={() => onChange({ align })}
          />
        ))}
      </div>
      {(pageActions || actions || end) && (
        <div className="ms-auto flex shrink-0 items-center gap-1.5">
          {pageActions}
          {actions && (
            <div className="flex gap-1">
              <IconButton
                icon={RiFileCopyLine}
                className={cx(button, "hidden sm:inline-flex")}
                aria-label="Duplicate selected object"
                title="Duplicate (Ctrl+D)"
                disabled={!actions.can("duplicate")}
                onClick={() => actions.run("duplicate")}
              />
              <IconButton
                icon={RiInformationLine}
                className={cx(button, "hidden sm:inline-flex")}
                aria-label="Selected object information"
                title="Information"
                onClick={() => actions.run("info")}
                disabled={!actions.can("info")}
              />
              <IconButton
                icon={RiDeleteBinLine}
                className={button}
                aria-label="Delete selected object"
                title="Delete"
                disabled={!actions.can("delete")}
                onClick={() => actions.run("delete")}
              />
            </div>
          )}
          {end}
        </div>
      )}
    </div>
  );
}
