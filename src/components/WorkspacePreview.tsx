"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/base/buttons/button";
import { SampleBook } from "./SampleBook";

export function WorkspacePreview() {
  const [variant, setVariant] = useState<"family" | "travel">("family");
  const [zoom, setZoom] = useState(100);
  return (
    <div className="page-content workspace-page">
      <div className="workspace-title">
        <div>
          <Link href="/" className="text-link text-xs">
            ← Overview
          </Link>
          <h1>Your story, in the making.</h1>
        </div>
        <span className="preview-badge">Workspace preview</span>
      </div>
      <p className="workspace-notice">
        Explore the layout with a sample spread. Uploading, editing and saving
        your own album are coming next.
      </p>
      <section className="editor-frame" aria-label="Sample album workspace">
        <div className="editor-toolbar">
          <span className="font-medium text-sm">
            {variant === "family" ? "Our little life" : "Somewhere with you"}
          </span>
          <span className="text-xs text-muted">Sample album · not saved</span>
        </div>
        <div className="editor-body">
          <aside className="editor-tools" aria-label="Sample spreads">
            <p className="eyebrow">TRY A SPREAD</p>
            <Button
              color={variant === "family" ? "primary" : "secondary"}
              aria-pressed={variant === "family"}
              onPress={() => setVariant("family")}
            >
              Everyday moments
            </Button>
            <Button
              color={variant === "travel" ? "primary" : "secondary"}
              aria-pressed={variant === "travel"}
              onPress={() => setVariant("travel")}
            >
              A little adventure
            </Button>
            <p className="tool-note">
              One space for photos, layouts and little details. Built around
              your memories.
            </p>
          </aside>
          <div className="editor-canvas">
            <div
              className="canvas-book"
              style={{ transform: `scale(${zoom / 100})` }}
            >
              <SampleBook variant={variant} />
            </div>
          </div>
        </div>
        <div className="editor-bottom">
          <p className="text-xs text-muted" aria-live="polite">
            {variant === "family" ? "Everyday moments" : "A little adventure"} ·
            Sample spread
          </p>
          <div className="zoom-controls">
            <Button
              color="tertiary"
              onPress={() => setZoom((value) => Math.max(60, value - 10))}
              isDisabled={zoom === 60}
              aria-label="Zoom out"
            >
              −
            </Button>
            <span aria-live="polite">{zoom}%</span>
            <Button
              color="tertiary"
              onPress={() => setZoom((value) => Math.min(120, value + 10))}
              isDisabled={zoom === 120}
              aria-label="Zoom in"
            >
              +
            </Button>
            <Button color="tertiary" onPress={() => setZoom(100)}>
              Reset
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
