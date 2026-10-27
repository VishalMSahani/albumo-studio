/* eslint-disable @next/next/no-img-element -- Private signed previews must bypass the public image optimizer. */
"use client";
import "./book-workspace.css";
import { BookSpread } from "./BookSpread";
import { pageWidthIn, type PageAppearance } from "./page-appearance";
import { UploadPhotos } from "../collection/UploadPhotos";
import { PrintChecks, type PrintReport } from "./PrintChecks";
import { AlbumSteps } from "@/components/AlbumSteps";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { storefrontUrl } from "@/lib/config";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import { SessionGate } from "@/features/session/SessionProvider";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { ConfigurationSummary } from "../collection/ConfigurationSummary";
import {
  makeDocument,
  type AlbumDocument,
  type DesignData,
  type Placement,
} from "./document";
function Designer({
  id,
  initialPreview = false,
  replacePhoto,
}: {
  id: string;
  initialPreview?: boolean;
  replacePhoto?: string;
}) {
  const [printReport, setPrintReport] = useState<PrintReport | null>(null);
  const [guides, setGuides] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  useEffect(() => {
    if (!focusMode) return;
    const exit = (event: KeyboardEvent) => { if (event.key === "Escape") setFocusMode(false); };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [focusMode]);
  const [data, setData] = useState<DesignData | null>(null);
  const [doc, setDoc] = useState<AlbumDocument | null>(null);
  const [revision, setRevision] = useState(0);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [active, setActive] = useState(-1);
  const [slot, setSlot] = useState(0);
  const [preview, setPreview] = useState(initialPreview);
  const [reload, setReload] = useState(0);
  const [photoRefresh, setPhotoRefresh] = useState(0);
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [tool, setTool] = useState<"photos" | "text">("photos");
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<{
    past: AlbumDocument[];
    future: AlbumDocument[];
  }>({ past: [], future: [] });
  const locked = useRef(false);
  const mounted = useRef(false);
  const base = `/api/studio/projects/${id}/design`;
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    api
      .get<DesignData>(base, { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return;
        const initial = value.document || makeDocument(value);
        setData(value);
        setDoc(initial);
        if (replacePhoto) {
          const pageIndex =
            initial.cover.photo?.assetId === replacePhoto
              ? -1
              : initial.pages.findIndex((p) =>
                  p.photos.some((photo) => photo.assetId === replacePhoto),
                );
          setActive(pageIndex);
          setSlot(
            pageIndex < 0
              ? 0
              : Math.max(
                  0,
                  initial.pages[pageIndex].photos.findIndex(
                    (p) => p.assetId === replacePhoto,
                  ),
                ),
          );
        }
        setRevision(value.revision);
        setSaved(value.document ? JSON.stringify(value.document) : "");
        setError("");
        setConflict(false);
        setHistory({ past: [], future: [] });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [base, reload, replacePhoto]);
  const loaded = !!data;
  // Refresh only signed preview URLs; never replace an in-progress design.
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    const timer = setInterval(
      async () => {
        if (document.hidden) return;
        try {
          const fresh = await api.get<DesignData>(base);
          if (alive)
            setData((value) =>
              value ? { ...value, photos: fresh.photos } : value,
            );
        } catch {
          /* Next save reports access changes. */
        }
      },
      photoRefresh ? 4000 : 5 * 60_000,
    );
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [base, loaded, photoRefresh]);
  const dirty = !!doc && JSON.stringify(doc) !== saved;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const save = useCallback(async () => {
    if (!doc || !dirty || locked.current || conflict || data?.archived) return;
    locked.current = true;
    setSaving(true);
    setError("");
    const snapshot = JSON.stringify(doc);
    try {
      const result = await api.put<{ revision: number }>(base, {
        baseRevision: revision,
        document: doc,
      });
      if (mounted.current) {
        setRevision(result.revision);
        setSaved(snapshot);
      }
    } catch (error) {
      if (mounted.current) {
        setError(errorMessage(error));
        if (error instanceof ApiError && error.status === 409)
          setConflict(true);
      }
    } finally {
      locked.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [base, doc, dirty, revision, conflict, data?.archived]);
  useEffect(() => {
    if (!dirty || saving || error || conflict) return;
    const timer = setTimeout(save, 1800);
    return () => clearTimeout(timer);
  }, [dirty, saving, error, conflict, save]);
  function change(next: AlbumDocument) {
    if (!doc || data?.archived || conflict) return;
    setHistory((value) => ({
      past: [...value.past.slice(-29), doc],
      future: [],
    }));
    setDoc(next);
  }
  function moveHistory(direction: "past" | "future") {
    if (!doc) return;
    const values = history[direction];
    if (!values.length) return;
    const next = values[values.length - 1];
    setHistory(
      direction === "past"
        ? { past: values.slice(0, -1), future: [...history.future, doc] }
        : { past: [...history.past, doc], future: values.slice(0, -1) },
    );
    setDoc(next);
  }
  function place(photo: Placement | null, target = active, targetSlot = slot) {
    if (!doc) return;
    if (target === -1) change({ ...doc, cover: { ...doc.cover, photo } });
    else
      change({
        ...doc,
        pages: doc.pages.map((page, index) =>
          index !== target
            ? page
            : {
                ...page,
                photos: photo
                  ? Object.assign([...page.photos], {
                      [Math.min(targetSlot, page.photos.length)]: photo,
                    })
                  : page.photos.filter((_, index) => index !== targetSlot),
              },
        ),
      });
  }
  function movePage(offset: number) {
    if (
      !doc ||
      active < 0 ||
      active + offset < 0 ||
      active + offset >= doc.pages.length
    )
      return;
    const pages = [...doc.pages];
    [pages[active], pages[active + offset]] = [
      pages[active + offset],
      pages[active],
    ];
    change({ ...doc, pages });
    setActive(active + offset);
  }
  if (!doc || !data)
    return (
      <div className="project-message">
        <h1>Your design workspace</h1>
        <p role="status">{error || "Opening your photos…"}</p>
        <Link href={`/projects/${id}/photos`} className="text-link">
          Return to photos
        </Link>
        <Button
          color="secondary"
          onPress={() => setReload((value) => value + 1)}
        >
          Try again
        </Button>
      </div>
    );
  const page = active === -1 ? null : doc.pages[active];
  const placement = page ? page.photos[slot] : doc.cover.photo;
  const size = data.configuration.options.find(
    (option) => option.kind === "dimension",
  );
  const ratio = size?.width && size.height ? size.width / size.height : 1;
  const used = new Set([
    ...(doc.cover.photo ? [doc.cover.photo.assetId] : []),
    ...doc.pages.flatMap((page) => page.photos.map((photo) => photo.assetId)),
  ]);
  const appearance =
    page?.appearance ?? (active < 0 ? doc.cover.appearance : undefined);
  function setAppearance(patch: PageAppearance) {
    if (!doc) return;
    const next = { ...appearance, ...patch };
    change(
      active < 0
        ? { ...doc, cover: { ...doc.cover, appearance: next } }
        : {
            ...doc,
            pages: doc.pages.map((value, index) =>
              index === active ? { ...value, appearance: next } : value,
            ),
          },
    );
  }
  const editable = !data.archived && !conflict && !adding;
  const complete =
    !!doc.cover.photo &&
    doc.pages.every((p) => p.photos.length === (p.layout === "duo" ? 2 : 1));
  return (
    <div className={`designer book-designer ${focusMode ? "focus-mode" : ""}`}>
      <AlbumSteps current={preview ? "Preview" : "Design"} />
      <div className="designer-top">
        <div className="designer-identity">
          <Link
            className="text-link"
            href={`/projects/${id}/photos`}
            onClick={(event) => {
              if (dirty) {
                event.preventDefault();
                setError("Save your changes before returning to your photos.");
              }
            }}
          >
            ← Your photos
          </Link>
          <header className="project-heading">
            <h1>{data.title}</h1>
            <p>
              {size?.width && size.height
                ? `${size.width} × ${size.height} ${size.unit || "in"} · `
                : ""}
              {data.pageCount} pages
            </p>
          </header>
        </div>
        <div className="designer-save">
          <Button color="tertiary" aria-pressed={focusMode} onPress={() => { setFocusMode(!focusMode); window.scrollTo({ top: 0 }); }}>{focusMode ? "Exit focus view" : "Focus view"}</Button>
          <span role="status">
            {data.archived
              ? "Archived · read only"
              : saving
                ? "Saving…"
                : dirty
                  ? "Unsaved changes"
                  : "All changes saved"}
          </span>
          <Button
            color="secondary"
            isDisabled={!editable || !dirty}
            isLoading={saving}
            onPress={save}
          >
            Save design
          </Button>
          {preview && (
            <Button
              isLoading={adding}
              isDisabled={
                !editable ||
                dirty ||
                saving ||
                !complete ||
                !printReport?.accepted
              }
              onPress={async () => {
                if (locked.current || dirty || adding) return;
                locked.current = true;
                setAdding(true);
                setError("");
                try {
                  const destination = storefrontUrl("/cart");
                  await api.post(`/api/checkout/albums/${id}`, {
                    baseRevision: revision,
                  });
                  window.location.assign(destination);
                } catch (error) {
                  setError(errorMessage(error));
                  setAdding(false);
                } finally {
                  locked.current = false;
                }
              }}
            >
              Add to cart
            </Button>
          )}
          <Button
            color={preview ? "secondary" : "primary"}
            onPress={() => setPreview(!preview)}
          >
            {preview ? "Back to editing" : "Preview book"}
          </Button>
        </div>
      </div>
      {preview && (
        <p className="project-feedback">
          {!complete
            ? "Fill every photo slot before adding your album to the cart."
            : dirty || saving
              ? "Your latest changes must finish saving before you add this album."
              : "Review your design checks, then continue to your cart on Albumo."}
        </p>
      )}

      {error && (
        <div className="project-feedback" role="alert">
          <p>{error}</p>
          {conflict && (
            <>
              <p>
                Your local edits are still visible. Loading the saved version
                replaces them.
              </p>
              <Button
                color="secondary"
                onPress={() => setReload((value) => value + 1)}
              >
                Load saved version
              </Button>
            </>
          )}
        </div>
      )}
      <div className={`book-workspace ${preview ? "is-preview" : ""}`}>
        {!preview && (
          <aside className="book-library" aria-label="Your photo library">
            <details className="library-drawer" open>
              <summary>
                Photos <span>{data.photos.length}</span>
              </summary>
              <details className="library-upload">
                <summary>+ Add photos</summary>
                <UploadPhotos
                  projectId={id}
                  disabled={!editable}
                  onComplete={() => setPhotoRefresh((value) => value + 1)}
                />
              </details>
              <Input
                label="Find a photo"
                value={query}
                onChange={setQuery}
                placeholder="Search filename"
              />
              <label className="unused-filter">
                <input
                  type="checkbox"
                  checked={unusedOnly}
                  onChange={(event) => setUnusedOnly(event.target.checked)}
                />{" "}
                Unused only (
                {data.photos.filter((photo) => !used.has(photo.id)).length})
              </label>
              <p className="library-hint">
                Select a space, then choose a photo.
              </p>
              <div className="library-photos">
                {data.photos
                  .filter(
                    (photo) =>
                      photo.filename
                        .toLowerCase()
                        .includes(query.toLowerCase()) &&
                      (!unusedOnly || !used.has(photo.id)),
                  )
                  .map((photo) => (
                    <button
                      type="button"
                      key={photo.id}
                      disabled={!editable}
                      aria-label={`Place ${photo.filename}`}
                      title={photo.filename}
                      draggable={editable}
                      onDragStart={(event) =>
                        event.dataTransfer.setData(
                          "application/albumo-photo",
                          photo.id,
                        )
                      }
                      onClick={() => place({ assetId: photo.id, x: 50, y: 50 })}
                    >
                      <img
                        src={photo.previewUrl}
                        alt={photo.filename}
                        loading="lazy"
                        draggable={false}
                        referrerPolicy="no-referrer"
                      />
                      {used.has(photo.id) && (
                        <span aria-label="Used in book">✓</span>
                      )}
                    </button>
                  ))}
              </div>
              {!data.photos.some(
                (photo) =>
                  photo.filename.toLowerCase().includes(query.toLowerCase()) &&
                  (!unusedOnly || !used.has(photo.id)),
              ) && <p role="status">No matching photos.</p>}
            </details>
          </aside>
        )}
        <div className="book-desk">
          {!preview && (
            <section className="design-controls" aria-label="Editing tools">
              <div className="collection-actions">
                <Button
                  color="secondary"
                  isDisabled={!editable || !history.past.length}
                  onPress={() => moveHistory("past")}
                >
                  Undo
                </Button>
                <Button
                  color="secondary"
                  isDisabled={!editable || !history.future.length}
                  onPress={() => moveHistory("future")}
                >
                  Redo
                </Button>
              </div>
              <label className="project-field">
                Template
                <select
                  value={doc.template}
                  disabled={!editable}
                  onChange={(event) =>
                    change({
                      ...doc,
                      template: event.target.value as AlbumDocument["template"],
                    })
                  }
                >
                  <option value="everyday">Everyday</option>
                  <option value="travel">Travel</option>
                  <option value="celebration">Celebration</option>
                </select>
              </label>
              <div className="tool-modes">
                <Button
                  aria-expanded={toolsOpen && tool === "photos"}
                  color={
                    toolsOpen && tool === "photos" ? "primary" : "secondary"
                  }
                  onPress={() => {
                    setTool("photos");
                    setToolsOpen(tool !== "photos" || !toolsOpen);
                  }}
                >
                  Photos
                </Button>
                <Button
                  aria-expanded={toolsOpen && tool === "text"}
                  color={toolsOpen && tool === "text" ? "primary" : "secondary"}
                  onPress={() => {
                    setTool("text");
                    setToolsOpen(tool !== "text" || !toolsOpen);
                  }}
                >
                  Text
                </Button>
                <span>{active < 0 ? "Cover" : `Page ${active + 1}`}</span>
              </div>
              <div hidden={!toolsOpen} className={`tool-options tool-${tool}`}>
                {page ? (
                  <>
                    <label className="project-field layout-control">
                      Page layout
                      <select
                        value={page.layout}
                        disabled={!editable}
                        onChange={(event) => {
                          const layout = event.target.value as "full" | "duo";
                          setSlot(0);
                          change({
                            ...doc,
                            pages: doc.pages.map((value, index) =>
                              index === active
                                ? {
                                    ...value,
                                    layout,
                                    photos: value.photos.slice(
                                      0,
                                      layout === "duo" ? 2 : 1,
                                    ),
                                  }
                                : value,
                            ),
                          });
                        }}
                      >
                        <option value="full">One photograph</option>
                        <option value="duo">Two photographs</option>
                      </select>
                    </label>
                    <div className="text-control">
                      <Input
                        label="Caption"
                        value={page.caption}
                        maxLength={300}
                        isDisabled={!editable}
                        onChange={(caption) =>
                          change({
                            ...doc,
                            pages: doc.pages.map((value, index) =>
                              index === active ? { ...value, caption } : value,
                            ),
                          })
                        }
                      />
                    </div>
                    <div className="collection-actions page-move-controls">
                      <Button
                        color="tertiary"
                        isDisabled={!editable || active === 0}
                        onPress={() => movePage(-1)}
                      >
                        Move earlier
                      </Button>
                      <Button
                        color="tertiary"
                        isDisabled={
                          !editable || active === doc.pages.length - 1
                        }
                        onPress={() => movePage(1)}
                      >
                        Move later
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="text-control">
                    <Input
                      label="Cover title"
                      value={doc.cover.title}
                      maxLength={120}
                      isDisabled={!editable}
                      onChange={(title) =>
                        change({ ...doc, cover: { ...doc.cover, title } })
                      }
                    />
                  </div>
                )}

                <fieldset
                  className="appearance-controls photo-control"
                  disabled={!editable}
                >
                  <legend>Photo edges</legend>
                  <div className="edge-choice">
                    <Button
                      color={appearance?.margin !== 0 ? "primary" : "secondary"}
                      isDisabled={!editable}
                      onPress={() => setAppearance({ margin: 6 })}
                    >
                      With margin
                    </Button>
                    <Button
                      color={appearance?.margin === 0 ? "primary" : "secondary"}
                      isDisabled={!editable}
                      onPress={() => setAppearance({ margin: 0 })}
                    >
                      Full page
                    </Button>
                  </div>
                  {appearance?.margin !== 0 && (
                    <label>
                      Margin {appearance?.margin ?? 6}%
                      <input
                        aria-label="Page margin"
                        type="range"
                        min="1"
                        max="12"
                        value={appearance?.margin ?? 6}
                        onChange={(event) =>
                          setAppearance({ margin: Number(event.target.value) })
                        }
                      />
                    </label>
                  )}
                </fieldset>
                <fieldset
                  className="appearance-controls text-control"
                  disabled={!editable}
                >
                  <legend>Text style</legend>
                  <label>
                    Font
                    <select
                      aria-label="Text font"
                      value={appearance?.font ?? "sans"}
                      onChange={(event) =>
                        setAppearance({
                          font: event.target.value as PageAppearance["font"],
                        })
                      }
                    >
                      <option value="sans">Modern</option>
                      <option value="serif">Editorial</option>
                      <option value="classic">Classic</option>
                    </select>
                  </label>
                  <label>
                    Size (pt)
                    <select aria-label="Text size" value={appearance?.fontSize ?? ""} onChange={event => setAppearance({ fontSize: event.target.value ? Number(event.target.value) : undefined })}>
                      <option value="">Auto</option>
                      {Array.from(new Set([8,10,12,14,16,18,20,24,28,32,36,40,48,...(appearance?.fontSize ? [appearance.fontSize] : [])])).sort((a,b)=>a-b).map(value => <option key={value} value={value}>{value} pt</option>)}
                    </select>
                  </label>
                  <label>
                    Align
                    <select
                      aria-label="Text alignment"
                      value={appearance?.align ?? "center"}
                      onChange={(event) =>
                        setAppearance({
                          align: event.target.value as PageAppearance["align"],
                        })
                      }
                    >
                      <option value="left">Left</option>
                      <option value="center">Centre</option>
                      <option value="right">Right</option>
                    </select>
                  </label>
                </fieldset>
                {placement && (
                  <details className="photo-position photo-control">
                    <summary>Photo position</summary>
                    <fieldset className="crop-controls" disabled={!editable}>
                      <legend>Photo position · space {slot + 1}</legend>
                      <label>
                        Left / right
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={placement.x}
                          onChange={(event) =>
                            place({
                              ...placement,
                              x: Number(event.target.value),
                            })
                          }
                        />
                      </label>
                      <label>
                        Up / down
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={placement.y}
                          onChange={(event) =>
                            place({
                              ...placement,
                              y: Number(event.target.value),
                            })
                          }
                        />
                      </label>
                      <Button
                        color="tertiary"
                        isDisabled={!editable}
                        onPress={() => place({ ...placement, x: 50, y: 50 })}
                      >
                        Centre photo
                      </Button>
                      <Button
                        color="tertiary"
                        isDisabled={!editable}
                        onPress={() => place(null)}
                      >
                        Clear this space
                      </Button>
                    </fieldset>
                  </details>
                )}
              </div>
            </section>
          )}
          <BookSpread
            document={doc}
            photos={data.photos}
            active={active}
            slot={slot}
            ratio={ratio}
            widthIn={pageWidthIn(data.configuration.options)}
            preview={preview}
            editable={editable}
            guides={
              preview && guides && printReport?.profile
                ? {
                    x: (printReport.profile.safeMm / printReport.widthMm) * 100,
                    y:
                      (printReport.profile.safeMm / printReport.heightMm) * 100,
                  }
                : undefined
            }
            onSelect={(page, space) => {
              setActive(page);
              setSlot(space);
            }}
            onPlace={place}
          />
          <p className="draft-note">
            Digital preview. Final print proof is confirmed separately.
          </p>
        </div>
      </div>
      {preview && (
        <PrintChecks
          id={id}
          revision={revision}
          dirty={dirty || saving}
          onReport={setPrintReport}
          onSelect={(page, slot) => {
            setActive(page);
            setSlot(slot);
            setPreview(false);
          }}
        />
      )}
      {preview && printReport?.profile && (
        <label className="proof-confirm">
          <input
            type="checkbox"
            checked={guides}
            onChange={(e) => setGuides(e.target.checked)}
          />
          Show safe margins (
          {printReport.bleedWidthMm.toFixed(1)} x{" "}
          {printReport.bleedHeightMm.toFixed(1)} mm including bleed)
        </label>
      )}
      <ConfigurationSummary value={data.configuration} />
    </div>
  );
}
export function AlbumDesigner({
  id,
  initialPreview = false,
  replacePhoto,
}: {
  id: string;
  initialPreview?: boolean;
  replacePhoto?: string;
}) {
  return (
    <SessionGate>
      <Designer
        key={`${id}-${initialPreview}`}
        id={id}
        initialPreview={initialPreview}
        replacePhoto={replacePhoto}
      />
    </SessionGate>
  );
}
