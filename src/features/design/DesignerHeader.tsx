"use client";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import albumoLogo from "../../../public/albumo-logo.png";
import { Button } from "@/components/base/buttons/button";
import { AlbumSteps } from "@/components/AlbumSteps";
import {
  Popover,
  PopoverHeader,
  PopoverTrigger,
} from "@/components/base/popover/popover";
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiCheckLine,
  RiArrowDownSLine,
} from "@remixicon/react";

const action =
  "min-h-9! rounded-full px-2.5 text-body-2-medium lg:min-h-10! lg:px-3 2xl:min-h-11! 2xl:px-4 [&_[data-text]]:inline-flex [&_[data-text]]:items-center [&_[data-text]]:gap-2";

export function DesignerHeader({
  title,
  pageCount,
  activePageLabel,
  historyControls,
  preview,
  backHref,
  dirty,
  saving,
  archived,
  focusMode,
  adding,
  editable,
  onUnsavedBack,
  onFocus,
  onSave,
  onPreview,
  onEdit,
  onReview,
}: {
  title: string;
  pageCount: number;
  activePageLabel: string;
  historyControls: ReactNode;
  preview: boolean;
  backHref: string;
  dirty: boolean;
  saving: boolean;
  archived: boolean;
  focusMode: boolean;
  adding: boolean;
  editable: boolean;
  onUnsavedBack: () => void;
  onFocus: () => void;
  onSave: () => Promise<unknown>;
  onPreview: () => Promise<void>;
  onEdit: () => void;
  onReview: () => void;
}) {
  const [progressOpen, setProgressOpen] = useState(false);
  const previewButton = useRef<HTMLButtonElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const previousMode = useRef(preview);
  useEffect(() => {
    if (previousMode.current === preview) return;
    previousMode.current = preview;
    (preview ? reviewButton : previewButton).current?.focus();
  }, [preview]);
  return (
    <header
      className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-separator-border bg-background-primary-default px-3 py-1.5 lg:gap-2 lg:px-4 lg:py-2 2xl:gap-3 2xl:px-6 2xl:py-3"
      data-designer-header
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-3 2xl:gap-4">
        <Image
          src={albumoLogo}
          alt="Albumo"
          className="h-auto w-16 shrink-0 lg:w-20 2xl:w-24"
          preload
        />
        <div className="min-w-0 border-s border-separator-border ps-2 lg:ps-3 2xl:ps-4">
          <h1 className="truncate text-body-medium text-text-primary">
            {title}
          </h1>
          <div className="flex flex-wrap items-center gap-1 text-caption-1-regular text-text-tertiary">
            <span>{pageCount} pages</span>
            <PopoverTrigger
              isOpen={progressOpen}
              onOpenChange={setProgressOpen}
            >
              <Button
                color="tertiary"
                onKeyDown={(event) => {
                  if (event.key === "Escape" && progressOpen) {
                    event.preventDefault();
                    event.stopPropagation();
                    setProgressOpen(false);
                  }
                }}
                className="min-h-6! rounded-md! px-1! py-0! text-caption-1-medium!"
                aria-label={`Album progress, step ${preview ? 4 : 3} of 5: ${preview ? "Preview" : "Design"}`}
              >
                <span className="inline-flex items-center gap-1">
                  {preview ? "Preview" : "Design"} {preview ? 4 : 3}/5
                  <RiArrowDownSLine className="size-3" aria-hidden />
                </span>
              </Button>
              <Popover aria-label="Album progress" placement="bottom start">
                <PopoverHeader title="Album progress" />
                <AlbumSteps current={preview ? "Preview" : "Design"} />
              </Popover>
            </PopoverTrigger>
            {!preview && (
              <span className="tool-modes hidden whitespace-nowrap xl:inline">
                {activePageLabel}
              </span>
            )}
          </div>
        </div>
        {!preview && historyControls}
      </div>
      <div className="flex min-w-0 shrink-0 items-center gap-1 max-sm:w-full max-sm:justify-between lg:gap-2">
        {preview ? (
          <>
            <Button
              color="tertiary"
              className={action}
              isDisabled={adding}
              onPress={onEdit}
            >
              <RiArrowLeftLine className="size-4" aria-hidden />
              Back to editing
            </Button>
            <Button
              ref={reviewButton}
              className={action}
              isDisabled={adding}
              onPress={onReview}
            >
              Review &amp; continue
              <RiArrowRightLine className="size-4" aria-hidden />
            </Button>
          </>
        ) : (
          <>
            <Link
              href={backHref}
              onClick={(event) => {
                if (dirty) {
                  event.preventDefault();
                  onUnsavedBack();
                }
              }}
              className="inline-flex min-h-9 items-center gap-1 rounded-full px-1.5 text-body-2-medium lg:min-h-10 lg:gap-2 lg:px-2 text-text-secondary outline-none hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            >
              <RiArrowLeftLine className="size-4" aria-hidden />
              <span className="max-sm:sr-only">Your </span>photos
            </Link>
            <Button
              color="tertiary"
              className="min-h-9! px-2 text-body-2-medium lg:min-h-10!"
              aria-pressed={focusMode}
              aria-label={focusMode ? "Exit focus view" : "Focus view"}
              onPress={onFocus}
            >
              {focusMode ? "Exit focus" : "Focus"}
            </Button>
            <Button
              color="tertiary"
              className={action}
              isDisabled={!editable || !dirty}
              isLoading={saving}
              onPress={async () => {
                await onSave();
              }}
              aria-label={dirty ? "Save design" : "All changes saved"}
            >
              <span role="status">
                {archived ? (
                  "Read only"
                ) : saving ? (
                  "Saving..."
                ) : dirty ? (
                  "Save design"
                ) : (
                  <>
                    <RiCheckLine
                      className="inline size-4 text-accent-600"
                      aria-hidden
                    />
                    <span className="sr-only xl:not-sr-only">
                      All changes saved
                    </span>
                  </>
                )}
              </span>
            </Button>
            <Button
              className={action}
              isLoading={saving}
              ref={previewButton}
              isDisabled={adding}
              onPress={onPreview}
            >
              Preview book
              <RiArrowRightLine className="size-4" aria-hidden />
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
