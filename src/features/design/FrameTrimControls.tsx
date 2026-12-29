/* eslint-disable @next/next/no-img-element -- Signed illustration previews bypass image optimization. */
"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Slider } from "@/components/base/slider/slider";
import type { ElementPlacement } from "./layout-model";
import { elementImageStyle, elementViewportStyle } from "./PageArtwork";
import type { StudioElement } from "./document";
import {
  EMPTY_TRIM,
  fitArtworkFrame,
  illustrationAlphaBounds,
  trimElementFrame,
  type TrimEdges,
} from "./element-trim";

const edges = [
  ["left", "right", "width"],
  ["top", "bottom", "height"],
  ["right", "left", "width"],
  ["bottom", "top", "height"],
] as const;

export function FrameTrimControls({
  element,
  ratio,
  asset,
  onApply,
}: {
  element: ElementPlacement;
  ratio: number;
  asset?: StudioElement | undefined;
  onApply: (element: ElementPlacement) => void;
}) {
  const [trim, setTrim] = useState<TrimEdges>(EMPTY_TRIM);
  const [fitting, setFitting] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const cut = trimElementFrame(element, trim, ratio);
  const aspectRatio = (element.width * ratio) / element.height;
  async function fit() {
    if (!asset?.width || !asset.height || fitting) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setFitting(true);
    setMessage("");
    let alpha;
    try {
      if (asset.previewUrl)
        alpha = await illustrationAlphaBounds(
          asset.previewUrl,
          controller.signal,
        );
    } catch {
      // Frame letterboxing can still be trimmed when the image host restricts pixel access.
    }
    if (controller.signal.aborted) return;
    const next = fitArtworkFrame(
      element,
      { width: asset.width, height: asset.height },
      ratio,
      alpha,
    );
    setTrim(next);
    if (trimElementFrame(element, next, ratio) === element)
      setMessage("No empty frame space found. You can trim an edge manually.");
    setFitting(false);
  }

  return (
    <div className="grid gap-3">
      <Button
        color="secondary"
        isLoading={fitting}
        isDisabled={!asset?.width || !asset.height}
        onPress={fit}
      >
        Fit to artwork
      </Button>
      <p className="text-caption-1-regular text-text-secondary">
        Move the frame edges to cut away space. The illustration stays the same
        size.
      </p>
      <div
        className="relative mx-auto overflow-hidden rounded-md border border-border-button-default bg-background-secondary-default"
        style={{
          aspectRatio,
          width: `min(100%, ${Math.max(12, aspectRatio * 96)}px)`,
        }}
        aria-hidden="true"
      >
        {asset?.previewUrl && (
          <div style={elementViewportStyle(element.frameCrop)}>
            <img
              src={asset.previewUrl}
              alt=""
              style={elementImageStyle(element)}
              referrerPolicy="no-referrer"
            />
          </div>
        )}
        <span
          className="absolute rounded-xs border-2 border-accent-600"
          style={{
            top: trim.top + "%",
            right: trim.right + "%",
            bottom: trim.bottom + "%",
            left: trim.left + "%",
          }}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {edges.map(([edge, opposite, axis]) => (
          <div key={edge} className="grid min-w-0 gap-1">
            <span className="text-caption-1-medium text-text-secondary">
              {edge[0].toUpperCase() + edge.slice(1)} {trim[edge]}%
            </span>
            <Slider
              aria-label={`Trim ${edge} edge`}
              thumbLabel={`Trim ${edge} edge`}
              showTooltip={false}
              minValue={0}
              maxValue={Math.max(
                0.1,
                Math.floor((100 - 200 / element[axis] - trim[opposite]) * 10) /
                  10,
              )}
              step={0.1}
              value={trim[edge]}
              isDisabled={fitting}
              onChange={(value) => {
                setMessage("");
                setTrim((current) => ({ ...current, [edge]: value }));
              }}
            />
          </div>
        ))}
      </div>
      {message && (
        <p role="status" className="text-caption-1-regular text-text-secondary">
          {message}
        </p>
      )}
      <Button
        isDisabled={fitting || cut === element}
        onPress={() => {
          onApply(cut);
          setTrim(EMPTY_TRIM);
          setMessage("Frame trimmed");
        }}
      >
        Apply trim
      </Button>
    </div>
  );
}
