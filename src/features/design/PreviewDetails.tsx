"use client";
import { useEffect, useRef } from "react";
import type { Configuration } from "../collection/types";
import { RiArrowDownSLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import {
  ScrollFade,
  useScrollFade,
} from "@/components/foundations/scroll-fade/scroll-fade";
import type { DesignReview } from "./PrintChecks";
export function PreviewDetails({
  configuration,
  pageCount,
  review,
  onSelect,
}: {
  configuration: Configuration;
  pageCount: number;
  review: DesignReview;
  onSelect: (page: number, slot: number) => void;
}) {
  const fade = useScrollFade();
  const scroller = useRef<HTMLDivElement>(null);
  const { report, error, retry, saving } = review;
  const attention =
    !!error ||
    (!!report &&
      (!!report.issues.length ||
        !!report.lowCount ||
        !!report.warningCount ||
        !!report.repeatedCount));
  useEffect(() => {
    if (error || (report && !report.canApprove))
      scroller.current?.closest("details")?.setAttribute("open", "");
  }, [report, error]);
  const photos =
    report?.slots.filter(
      (photo) =>
        photo.status === "low" ||
        photo.status === "unknown" ||
        photo.status === "warning" ||
        photo.repeated,
    ) ?? [];
  return (
    <details
      className="group/details shrink-0 border-b border-separator-border bg-background-primary-default"
      aria-label="Album details and review"
    >
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-2 text-body-2-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring">
        <span>Album details &amp; review</span>
        <span className="flex items-center gap-2 text-caption-1-regular text-text-secondary">
          {attention ? "Review needed" : `${pageCount} pages`}{" "}
          <span aria-hidden>·</span>
          <span className="group-open/details:hidden">View details</span>
          <span className="hidden group-open/details:inline">Hide details</span>
          <RiArrowDownSLine
            className="size-4 motion-safe:transition-transform group-open/details:rotate-180"
            aria-hidden
          />
        </span>
      </summary>
      <div className="relative">
        <div
          ref={scroller}
          onScroll={fade.onScroll}
          className="grid max-h-56 gap-5 overflow-y-auto overscroll-contain px-4 pb-4 sm:grid-cols-2"
        >
          <dl className="grid grid-cols-2 content-start gap-x-4 gap-y-3 text-body-2-regular text-text-secondary">
            <div>
              <dt className="text-text-tertiary">Album</dt>
              <dd className="text-text-primary">{configuration.productName}</dd>
            </div>
            {configuration.options
              .filter((option) => option.kind !== "pages")
              .map((option) => (
                <div key={option.kind + option.label}>
                  <dt className="text-text-tertiary">{option.label}</dt>
                  <dd className="text-text-primary">{option.value}</dd>
                </div>
              ))}
            <div>
              <dt className="text-text-tertiary">Pages</dt>
              <dd className="text-text-primary">{pageCount}</dd>
            </div>
            <div>
              <dt className="text-text-tertiary">Copies</dt>
              <dd className="text-text-primary">{configuration.quantity}</dd>
            </div>
          </dl>
          <section
            className="grid content-start gap-3 text-body-2-regular text-text-secondary"
            aria-label="Album review"
          >
            <p>
              Review every page, photo crop and text before approving your
              design.
            </p>
            {saving && <p role="status">Saving your latest changes...</p>}
            {!report && !saving && !error && (
              <p role="status">Loading your album review...</p>
            )}
            {error && (
              <div role="alert" className="grid gap-2 text-text-error-primary">
                {error}
                <Button color="tertiary" onPress={retry}>
                  Try again
                </Button>
              </div>
            )}
            {report?.issues.map((issue) => (
              <p key={issue} role="alert" className="text-text-error-primary">
                {issue === "Album dimensions are unavailable."
                  ? "We could not load the album size. Please try again or contact Albumo."
                  : issue.startsWith("Replace photos below")
                    ? "Replace the blurry or unavailable photos before continuing."
                    : issue.startsWith("This format needs")
                      ? "This album needs a layout adjustment. Please contact Albumo."
                      : issue}
              </p>
            ))}
            {!!report?.lowCount && (
              <p>Some photos may look blurry when printed.</p>
            )}
            {!!report?.warningCount && (
              <p>Review the photos below before continuing.</p>
            )}
            {!!report?.repeatedCount && (
              <p>
                Some photos appear more than once. Keep them if this is
                intentional.
              </p>
            )}
            {!attention && report && <p>Your album is ready to review.</p>}
            {!!photos.length && (
              <ul className="grid gap-2">
                {photos.map((photo) => (
                  <li
                    key={`${photo.page}-${photo.slot}`}
                    className="flex items-center justify-between gap-3"
                  >
                    <span>
                      {photo.label}
                      <span className="block text-caption-1-regular text-text-tertiary">
                        {photo.status === "low"
                          ? "May look blurry"
                          : photo.status === "unknown"
                            ? "Check this photo"
                            : photo.repeated
                              ? "Used more than once"
                              : "Check this photo"}
                      </span>
                    </span>
                    <Button
                      color="secondary"
                      onPress={() => onSelect(photo.page, photo.slot)}
                    >
                      Review photo
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <ScrollFade
          progress={fade.progress}
          surfaceClassName="from-background-primary-default"
        />
      </div>
    </details>
  );
}
