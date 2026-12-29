"use client";
import { Input } from "@/components/base/input/input";
import { Select, SelectItem } from "@/components/base/select/select";
import { FontSelect } from "./FontSelect";
import type { PageAppearance } from "./page-appearance";
export function PageTextSettings({
  cover,
  text,
  appearance,
  disabled,
  onText,
  onAppearance,
}: {
  cover: boolean;
  text: string;
  appearance: PageAppearance | undefined;
  disabled: boolean;
  onText: (value: string) => void;
  onAppearance: (patch: PageAppearance) => void;
}) {
  const sizes = Array.from(
    new Set([
      8,
      10,
      12,
      14,
      16,
      18,
      20,
      24,
      28,
      32,
      36,
      40,
      48,
      ...(appearance?.fontSize ? [appearance.fontSize] : []),
    ]),
  ).sort((a, b) => a - b);
  return (
    <details className="rounded-xl border border-border-button-default bg-background-primary-default p-3">
      <summary className="cursor-pointer text-body-2-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring">
        {cover ? "Cover title & style" : "Caption & page text"}
      </summary>
      <div className="mt-4 grid gap-4">
        <Input
          label={cover ? "Cover title" : "Caption"}
          value={text}
          maxLength={cover ? 120 : 300}
          isDisabled={disabled}
          onChange={onText}
        />
        <FontSelect
          label="Font"
          ariaLabel="Caption font"
          value={appearance?.font ?? "sans"}
          disabled={disabled}
          onChange={(font) => onAppearance({ font })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Select
            size="sm"
            label="Size (pt)"
            aria-label="Caption size"
            selectedKey={String(appearance?.fontSize ?? "auto")}
            isDisabled={disabled}
            triggerClassName="min-h-10 rounded-xl"
            onSelectionChange={(key) =>
              onAppearance({
                fontSize: key === "auto" ? undefined : Number(key),
              })
            }
          >
            <SelectItem id="auto" textValue="Auto">
              Auto
            </SelectItem>
            {sizes.map((size) => (
              <SelectItem key={size} id={String(size)} textValue={`${size} pt`}>
                {size} pt
              </SelectItem>
            ))}
          </Select>
          <Select
            size="sm"
            label="Align"
            aria-label="Caption alignment"
            selectedKey={appearance?.align ?? "center"}
            isDisabled={disabled}
            triggerClassName="min-h-10 rounded-xl"
            onSelectionChange={(key) =>
              onAppearance({ align: String(key) as PageAppearance["align"] })
            }
          >
            <SelectItem id="left" textValue="Left">
              Left
            </SelectItem>
            <SelectItem id="center" textValue="Centre">
              Centre
            </SelectItem>
            <SelectItem id="right" textValue="Right">
              Right
            </SelectItem>
          </Select>
        </div>
      </div>
    </details>
  );
}
