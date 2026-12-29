/* eslint-disable @next/next/no-img-element -- Private artwork bypasses public image optimization. */
import "./studio-fonts.css";
import type { CSSProperties, ReactNode, ImgHTMLAttributes } from "react";
import {
  fontFamily,
  pageFrames,
  photoAt,
  THEMES,
  type PageLike,
  type PhotoPlacement,
  type Frame,
  type ElementPlacement,
} from "./layout-model";
export type ArtPage = PageLike & {
  title?: string;
  photo?: PhotoPlacement | null;
};
export type ArtImage = { id: string; previewUrl: string | null; name?: string };
export type PageArtworkProps = {
  page: ArtPage;
  cover?: boolean;
  theme: string;
  widthIn?: number;
  photos: ArtImage[];
  elements?: ArtImage[];
  bleed?: { x: number; y: number };
  loading?: "lazy" | "eager";
  renderPhoto?: (props: ImgHTMLAttributes<HTMLImageElement>) => ReactNode;
};
export const frameStyle = (f: Frame): CSSProperties => ({
  position: "absolute",
  left: `${f.x}%`,
  top: `${f.y}%`,
  width: `${f.width}%`,
  height: `${f.height}%`,
  transform: f.rotation ? `rotate(${f.rotation}deg)` : undefined,
  transformOrigin: "center",
  zIndex: f.zIndex,
});
export const elementViewportStyle = (
  crop: ElementPlacement["frameCrop"],
): CSSProperties =>
  crop
    ? {
        position: "absolute",
        left: `${(-100 * crop.x) / crop.width}%`,
        top: `${(-100 * crop.y) / crop.height}%`,
        width: `${10000 / crop.width}%`,
        height: `${10000 / crop.height}%`,
        overflow: "hidden",
      }
    : { width: "100%", height: "100%" };

export const elementImageStyle = ({
  crop,
  flipX,
}: ElementPlacement): CSSProperties => ({
  width: "100%",
  height: "100%",
  objectFit: "contain",
  objectPosition: crop ? `${crop.x}% ${crop.y}%` : undefined,
  transformOrigin: crop ? `${crop.x}% ${crop.y}%` : undefined,
  transform: `scale(${crop?.zoom ?? 1})`,
  scale: flipX ? "-1 1" : undefined,
});

export function PageArtwork({
  page,
  cover = false,
  theme,
  widthIn = 8,
  photos,
  elements = [],
  renderPhoto,
  bleed,
  loading = "lazy",
}: PageArtworkProps) {
  const palette = THEMES.find((t) => t.id === theme) || THEMES[0];
  const ink = page.appearance?.margin === 0 ? "#ffffff" : palette.ink;
  const size = (pt: number) => `${(pt / (Math.max(widthIn, 1) * 72)) * 100}cqw`;
  const photo = (slot: number) =>
    cover ? (slot === 0 ? page.photo : undefined) : photoAt(page.photos, slot);
  const font = page.appearance?.font ?? palette.font;
  return (
    <div
      data-page-artwork
      style={{
        position: "absolute",
        inset: 0,
        overflow: bleed ? "visible" : "hidden",
        containerType: "inline-size",
        background: page.background || palette.background,
        color: ink,
        fontFamily: fontFamily(font),
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
      }}
    >
      <div
        className="album-photos"
        style={{ position: "absolute", inset: 0, display: "block", gap: 0 }}
      >
        {pageFrames(page, cover).map((raw, index) => {
          const frame = bleed
            ? {
                ...raw,
                x: raw.x < 0.01 ? -bleed.x : raw.x,
                y: raw.y < 0.01 ? -bleed.y : raw.y,
                width:
                  raw.width +
                  (raw.x < 0.01 ? bleed.x : 0) +
                  (raw.x + raw.width > 99.99 ? bleed.x : 0),
                height:
                  raw.height +
                  (raw.y < 0.01 ? bleed.y : 0) +
                  (raw.y + raw.height > 99.99 ? bleed.y : 0),
              }
            : raw;
          const placement = photo(index),
            url = photos.find((p) => p.id === placement?.assetId)?.previewUrl;
          const props: ImgHTMLAttributes<HTMLImageElement> = {
            src: url || undefined,
            alt: cover
              ? "Album cover photograph"
              : `Album photograph ${index + 1}`,
            draggable: false,
            loading,
            referrerPolicy: "no-referrer",
            decoding: "async",
            style: {
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: `${placement?.x ?? 50}% ${placement?.y ?? 50}%`,
              transformOrigin: `${placement?.x ?? 50}% ${placement?.y ?? 50}%`,
              transform: placement?.zoom
                ? `scale(${placement.zoom})`
                : undefined,
            },
          };
          return (
            <div
              className="album-slot"
              data-photo-frame={index}
              key={index}
              style={{
                ...frameStyle(frame),
                zIndex: frame.zIndex ?? 10,
                overflow: "hidden",
                borderRadius: 0,
                background: url ? "transparent" : "#eeeae5",
              }}
            >
              {url ? (
                renderPhoto ? (
                  renderPhoto(props)
                ) : (
                  <img {...props} alt={props.alt || ""} />
                )
              ) : (
                <span
                  style={{
                    display: "grid",
                    placeItems: "center",
                    height: "100%",
                    fontSize: "2.5cqw",
                    color: "#74675f",
                  }}
                >
                  Add photo
                </span>
              )}
            </div>
          );
        })}
      </div>
      {cover ? (
        <div
          className="album-cover-title"
          style={{
            position: "absolute",
            inset: "auto 6% 8%",
            textAlign: page.appearance?.align ?? "center",
            color: ink,
            zIndex: 15,
            fontFamily: fontFamily(font),
            pointerEvents: "none",
            textShadow:
              page.appearance?.margin === 0 ? "0 1px 4px #0009" : undefined,
          }}
        >
          <span style={{ fontSize: "1.8cqw", letterSpacing: ".3em" }}>
            ALBUMO
          </span>
          <h2
            style={{
              fontSize: page.appearance?.fontSize
                ? size(page.appearance.fontSize)
                : "5cqw",
              fontFamily: "inherit",
              lineHeight: 1.15,
              margin: "1.5cqw 0",
              overflowWrap: "anywhere",
            }}
          >
            {page.title}
          </h2>
          <p style={{ fontSize: "2.2cqw", margin: 0, color: "inherit" }}>
            A story worth keeping.
          </p>
        </div>
      ) : page.caption ? (
        <p
          className="album-caption"
          style={{
            position: "absolute",
            inset: "auto 6% 6%",
            zIndex: 15,
            margin: 0,
            fontSize: page.appearance?.fontSize
              ? size(page.appearance.fontSize)
              : "3cqw",
            textAlign: page.appearance?.align ?? "center",
            fontFamily: fontFamily(font),
            color: ink,
            lineHeight: 1.5,
            pointerEvents: "none",
            overflowWrap: "anywhere",
          }}
        >
          {page.caption}
        </p>
      ) : null}
      {page.elements?.map((e) => {
        const source = elements.find((a) => a.id === e.assetId);
        return source?.previewUrl ? (
          <div
            key={e.id}
            data-element-id={e.id}
            style={{
              ...frameStyle(e),
              zIndex: e.zIndex ?? 20,
              opacity: e.opacity ?? 1,
              overflow: e.crop || e.frameCrop ? "hidden" : undefined,
              pointerEvents: "none",
            }}
          >
            <div style={elementViewportStyle(e.frameCrop)}>
              <img
                src={source.previewUrl}
                alt={source.name || "Album decoration"}
                loading={loading}
                referrerPolicy="no-referrer"
                draggable={false}
                style={elementImageStyle(e)}
              />
            </div>
          </div>
        ) : null;
      })}
      {page.textBlocks?.map((t) => (
        <div
          key={t.id}
          data-text-id={t.id}
          style={{
            ...frameStyle(t),
            zIndex: t.zIndex ?? 30,
            fontFamily: fontFamily(t.font),
            fontSize: size(t.fontSize),
            fontWeight: t.bold ? 700 : 400,
            fontStyle: t.italic ? "italic" : "normal",
            textDecoration:
              [
                t.underline ? "underline" : "",
                t.strikethrough ? "line-through" : "",
              ]
                .filter(Boolean)
                .join(" ") || "none",
            color: t.color,
            textAlign: t.align,
            lineHeight: 1.25,
            whiteSpace: "pre-wrap",
            overflowWrap: "anywhere",
            overflow: "hidden",
            pointerEvents: "none",
          }}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
