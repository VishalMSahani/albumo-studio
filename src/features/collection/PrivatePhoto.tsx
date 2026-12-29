/* eslint-disable @next/next/no-img-element -- Private signed previews must bypass public optimization and caching. */
"use client";

import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { nextPreviewSource } from "@/features/collection/preview-source";
import { useDesignMedia } from "./design-media";

type Props = Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  "src" | "srcSet" | "alt"
> & {
  src: string;
  alt: string;
  rendition?: "thumbnail" | "preview";
};

/** Keep the same decoded photo when status polling only renews its signature. */
export function PrivatePhoto({ rendition = "preview", ...props }: Props) {
  return props.src.startsWith("studio-photo:") ? (
    <IndexedPhoto
      key={props.src + rendition}
      {...props}
      rendition={rendition}
    />
  ) : (
    <SignedPhoto {...props} />
  );
}

function IndexedPhoto({
  src,
  rendition = "preview",
  onError,
  ...props
}: Props) {
  const request = useDesignMedia();
  const anchor = useRef<HTMLSpanElement>(null);
  const retried = useRef(false);
  const [url, setUrl] = useState("");
  useEffect(() => {
    const node = anchor.current;
    if (!request || !node) return;
    let alive = true;
    let running = false;
    let loaded = false;
    let visible = false;
    const load = () => {
      if (!visible || running || loaded || !navigator.onLine) return;
      running = true;
      void request(src, rendition)
        .then(
          (value) => {
            loaded = true;
            if (alive) setUrl(value);
          },
          () => {},
        )
        .finally(() => {
          running = false;
        });
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        load();
      },
      { rootMargin: "96px" },
    );
    observer.observe(node);
    window.addEventListener("online", load);
    return () => {
      alive = false;
      observer.disconnect();
      window.removeEventListener("online", load);
    };
  }, [request, src, rendition]);
  if (!url)
    return (
      <span
        ref={anchor}
        aria-hidden
        className={props.className}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          ...props.style,
        }}
      />
    );
  return (
    <SignedPhoto
      {...props}
      src={url}
      onError={(event) => {
        onError?.(event);
        if (!request || retried.current) return;
        retried.current = true;
        void request(src, rendition, true).then(setUrl, () => {});
      }}
    />
  );
}

function SignedPhoto({ src, alt, onLoad, onError, ...props }: Props) {
  const [image, setImage] = useState({
    incoming: src,
    displayed: src,
    loaded: false,
    failed: false,
  });
  if (image.incoming !== src) {
    const displayed = nextPreviewSource(
      image.displayed,
      src,
      image.loaded,
      image.failed,
    );
    // Derive before commit so a changed signature never reaches the img unnecessarily.
    setImage({
      incoming: src,
      displayed,
      loaded: displayed === image.displayed && image.loaded,
      failed: false,
    });
  }
  return (
    <img
      {...props}
      alt={alt}
      src={image.displayed}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(event) => {
        const source = event.currentTarget.src;
        setImage((current) =>
          current.displayed === source && !current.loaded
            ? { ...current, loaded: true, failed: false }
            : current,
        );
        onLoad?.(event);
      }}
      onError={(event) => {
        // Expiry, clock correction or transient failure: retry with the latest authorized URL.
        setImage((current) =>
          current.displayed !== current.incoming
            ? {
                ...current,
                displayed: current.incoming,
                loaded: false,
                failed: false,
              }
            : { ...current, loaded: false, failed: true },
        );
        onError?.(event);
      }}
    />
  );
}
