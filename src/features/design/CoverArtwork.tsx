/* eslint-disable @next/next/no-img-element -- Cover illustrations have separate local preview and print files. */
import type { CSSProperties, ImgHTMLAttributes, ReactNode } from "react";
import { fontFamily } from "./layout-model";
import {
  BACK_COVER_PHOTO,
  backCoverFrames,
  backCoverPhoto,
  coverFrameStyle,
  coverFontId,
  coverTextFormat,
  type CoverTextFormat,
  FRONT_COVER_AREAS,
  coverIllustration,
  coverSymbol,
  DISPLAY_SPINE_RATIO,
  type CoverWrap,
} from "./cover-model";

export type CoverDesign = {
  title: string;
  wrap: CoverWrap;
  photo: {
    assetId: string;
    x: number;
    y: number;
    zoom?: number | undefined;
  } | null;
};
type Picture = { id: string; previewUrl: string | null };
type RenderPhoto = (props: ImgHTMLAttributes<HTMLImageElement>) => ReactNode;

export function CoverIcon({
  icon,
  bottom = false,
}: {
  icon: string;
  bottom?: boolean;
}) {
  const source = coverIllustration(icon);
  return source ? (
    <img
      src={source}
      alt=""
      draggable={false}
      decoding="async"
      style={{
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        objectFit: "contain",
        objectPosition: bottom ? "center bottom" : undefined,
        display: "block",
      }}
    />
  ) : (
    coverSymbol(icon)
  );
}

function coverTypeStyle(format: CoverTextFormat, size: string): CSSProperties {
  const alignment =
    format.align === "left"
      ? "start"
      : format.align === "right"
        ? "end"
        : "center";
  return {
    fontFamily: fontFamily(format.font),
    fontSize:
      format.fontSize === 100
        ? size
        : `calc(${size} * ${format.fontSize / 100})`,
    color: format.color,
    fontWeight: format.bold ? 700 : 400,
    fontStyle: format.italic ? "italic" : "normal",
    textDecorationLine:
      [
        format.underline ? "underline" : "",
        format.strikethrough ? "line-through" : "",
      ]
        .filter(Boolean)
        .join(" ") || "none",
    textAlign: format.align,
    justifyItems: alignment,
  };
}

export function CoverSide({
  cover,
  side,
  photos = [],
  renderPhoto,
  elements = [],
}: {
  cover: CoverDesign;
  side: "front" | "spine" | "back";
  photos?: readonly Picture[];
  elements?: readonly Picture[];
  renderPhoto?: RenderPhoto;
}) {
  const { title, wrap } = cover;
  const font = coverFontId(wrap);
  const mainText = coverTextFormat(wrap, "title");
  const subText = coverTextFormat(wrap, "subtitle");
  const spineText = coverTextFormat(wrap, "spine");
  const headlineWidth = mainText.font === "bebas-neue" ? 208 : 142;
  const illustration = elements.find(
    ({ id }) => id === wrap.frontElementId,
  )?.previewUrl;
  const base: CSSProperties = {
    position: "relative",
    width: "100%",
    height: "100%",
    overflow: "hidden",
    containerType: "size",
    color: wrap.ink,
    backgroundColor: wrap.background,
    fontFamily: fontFamily(font),
    textAlign: "center",
  };
  if (side === "spine")
    return (
      <div data-cover-side={side} style={base}>
        <span
          data-cover-type="spine"
          style={{
            position: "absolute",
            inset: "8% 0",
            width: "100%",
            display: "grid",
            placeItems: "center",
            writingMode: "vertical-rl",
            whiteSpace: "nowrap",
            overflow: "hidden",
            ...coverTypeStyle(
              spineText,
              `min(66cqw, ${Math.min(3, 90 / Math.max(1, Array.from(wrap.spine).length))}cqh)`,
            ),
            textTransform:
              spineText.font === "bebas-neue" ? "uppercase" : undefined,
          }}
        >
          {wrap.spine}
        </span>
      </div>
    );
  if (side === "front")
    return (
      <div data-cover-side={side} style={base}>
        <div
          data-cover-type="title"
          style={{
            ...coverFrameStyle(FRONT_COVER_AREAS.title),
            display: "grid",
            placeItems: "center",
            ...coverTypeStyle(
              mainText,
              `min(22cqw, 20cqh, ${Math.min(22, headlineWidth / Math.max(1, Array.from(title).length))}cqw)`,
            ),
            lineHeight: 1.04,
            whiteSpace: "pre-wrap",
            overflowWrap: "anywhere",
            overflow: wrap.textStyles?.title ? "hidden" : undefined,
            textTransform:
              mainText.font === "bebas-neue" ? "uppercase" : undefined,
          }}
        >
          {title}
        </div>
        <div
          data-cover-type="subtitle"
          style={{
            ...coverFrameStyle(FRONT_COVER_AREAS.subtitle),
            display: "grid",
            placeItems: "center",
            lineHeight: 1.12,
            ...coverTypeStyle(
              subText,
              `min(6cqw, 5cqh, ${Math.min(6, 144 / Math.max(1, Array.from(wrap.subtitle).length))}cqw)`,
            ),
            overflow: wrap.textStyles?.subtitle ? "hidden" : undefined,
            overflowWrap: "anywhere",
          }}
        >
          {wrap.subtitle}
        </div>
        <div
          aria-hidden="true"
          data-cover-illustration
          style={{
            ...coverFrameStyle(FRONT_COVER_AREAS.icon),
            display: "grid",
            gridTemplate: "minmax(0, 1fr) / minmax(0, 1fr)",
            overflow: "hidden",
            placeItems: "end center",
            fontSize: "min(38cqw, 33cqh)",
          }}
        >
          {illustration ? (
            <img
              src={illustration}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              style={{
                width: "100%",
                height: "100%",
                minHeight: 0,
                objectFit: "contain",
                objectPosition: "center bottom",
              }}
            />
          ) : (
            <CoverIcon icon={wrap.icon} bottom />
          )}
        </div>
      </div>
    );
  const hasPhotos = !!(wrap.backLayout || cover.photo);
  return (
    <div data-cover-side={side} style={base}>
      {hasPhotos ? (
        backCoverFrames(wrap).map((frame, slot) => {
          const photo = backCoverPhoto(cover, slot);
          const source =
            photo && photos.find(({ id }) => id === photo.assetId)?.previewUrl;
          const position = photo ? `${photo.x}% ${photo.y}%` : "50% 50%";
          const props: ImgHTMLAttributes<HTMLImageElement> = {
            src: source || undefined,
            alt: "",
            draggable: false,
            decoding: "async",
            referrerPolicy: "no-referrer",
            style: {
              width: "100%",
              height: "100%",
              display: "block",
              objectFit: "cover",
              objectPosition: position,
              transform: photo?.zoom ? `scale(${photo.zoom})` : undefined,
              transformOrigin: position,
            },
          };
          return (
            <div
              key={slot}
              data-photo-frame={slot}
              aria-hidden
              style={{ ...coverFrameStyle(frame), overflow: "hidden" }}
            >
              {source &&
                (renderPhoto ? renderPhoto(props) : <img {...props} alt="" />)}
            </div>
          );
        })
      ) : (
        <div
          aria-hidden
          style={{
            ...coverFrameStyle(BACK_COVER_PHOTO),
            display: "grid",
            gridTemplate: "minmax(0, 1fr) / minmax(0, 1fr)",
            placeItems: "center",
            fontSize: "min(30cqw,28cqh)",
          }}
        >
          <CoverIcon icon={wrap.backIcon} />
        </div>
      )}
      <div
        style={{
          position: "absolute",
          top: "86%",
          left: "38%",
          width: "24%",
          height: "8%",
          display: "grid",
          placeItems: "center",
        }}
      >
        <img
          src="/studio-cover/v1/albumo.png"
          alt="Albumo"
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            filter: `brightness(0) ${parseInt(wrap.background.slice(1, 3), 16) * 0.21 + parseInt(wrap.background.slice(3, 5), 16) * 0.72 + parseInt(wrap.background.slice(5, 7), 16) * 0.07 < 138 ? "invert(1)" : ""}`,
            opacity: 0.84,
          }}
        />
      </div>
    </div>
  );
}

export const COVER_SIDES = [
  ["back", "Back cover"],
  ["spine", "Spine"],
  ["front", "Front cover"],
] as const;

export function CoverSpread({
  cover,
  photos,
  renderPhoto,
  elements,
  overlay,
  spineRatio = DISPLAY_SPINE_RATIO,
  guides = false,
}: {
  cover: CoverDesign;
  photos?: readonly Picture[];
  renderPhoto?: RenderPhoto;
  elements?: readonly Picture[];
  overlay?: (side: (typeof COVER_SIDES)[number][0]) => ReactNode;
  spineRatio?: number;
  guides?: boolean;
}) {
  return (
    <div
      data-cover-spread
      style={{
        display: "grid",
        gridTemplateColumns: `1fr ${spineRatio}fr 1fr`,
        width: "100%",
        height: "100%",
      }}
    >
      {COVER_SIDES.map(([side, label]) => (
        <div
          key={side}
          aria-label={label}
          data-cover-panel={side}
          role="group"
          style={{
            position: "relative",
            minWidth: 0,
            minHeight: 0,
            height: "100%",
          }}
        >
          <CoverSide
            cover={cover}
            side={side}
            photos={photos}
            renderPhoto={renderPhoto}
            elements={elements}
          />
          {overlay?.(side)}
          {guides && side === "spine" && (
            <span
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                borderInline: "1px dashed currentColor",
                opacity: 0.42,
                pointerEvents: "none",
                color: cover.wrap.ink,
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}
