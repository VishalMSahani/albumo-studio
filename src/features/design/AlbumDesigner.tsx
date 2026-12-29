"use client";

import {
  BACK_COVER_LAYOUT_IDS,
  BACK_COVER_LAYOUTS,
  backCoverFrames,
  backCoverPhoto,
  coverComplete,
  coverPhotos,
  coverTextFormat,
  COVER_TEXT_LABELS,
  type CoverTextField,
} from "./cover-model";
import { COVER_BACK_TARGET, COVER_ICON_TARGET } from "./CoverOverlay";
import { Select, SelectItem } from "@/components/base/select/select";
import "./book-workspace.css";
import dynamic from "next/dynamic";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import {
  ScrollFade,
  useScrollFade,
} from "@/components/foundations/scroll-fade/scroll-fade";
import {
  RiArrowGoBackLine,
  RiArrowGoForwardLine,
  RiLayoutGridLine,
  RiShuffleLine,
} from "@remixicon/react";
import { DesignerHeader } from "./DesignerHeader";
import { LibraryTile, type LibraryPointerDrop } from "./LibraryTile";
import { StudioLoader } from "@/components/StudioLoader";
import { cx } from "@/utils/cx";
import {
  pageFrames,
  pageComplete,
  placePhoto,
  type LayoutFields,
} from "./layout-model";
import type { ObjectSelection } from "./CanvasObjects";
import type { StudioElement } from "./document";
import { presetTextBlocks, type TextPreset } from "./text-presets";
import { useDesignCommands } from "./useDesignCommands";
import { readObject, type ObjectTarget } from "./object-commands";
import {
  constrainFrame,
  motionBounds,
  frameAtPoint,
  type LibraryItem,
  type Point,
} from "./editing-geometry";
import {
  BackCoverCropControls,
  EditingToolbar,
  PositionTools,
} from "./EditingToolbar";
import { changePageMargin, updateObjectFrame } from "./editing-tools";
import { Textarea } from "@/components/base/textarea/textarea";
import { BookSpread } from "./BookSpread";
import { pageWidthIn, type PageAppearance } from "./page-appearance";
import { PrivatePhoto } from "../collection/PrivatePhoto";
import { DesignMediaProvider } from "../collection/design-media";
import { usePhotoPolling } from "../collection/usePhotoPolling";
import { PrintChecks, useDesignReview, type PrintReport } from "./PrintChecks";
import { PreviewDetails } from "./PreviewDetails";
import { CustomerApproval } from "./CustomerApproval";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BusinessAlbumSteps } from "@/features/business-albums/BusinessAlbumSteps";
import { photoLibraryPage } from "@/features/business-albums/workflow";
import { accessError, businessHref } from "@/features/business/api";
import Link from "next/link";
import { storefrontUrl } from "@/lib/config";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import {
  SessionGate,
  useStudioSession,
} from "@/features/session/SessionProvider";
import {
  designDraftScope,
  readDesignDraft,
  removeDesignDraft,
  sameDesignDraft,
  storeDesignDraft,
} from "./design-drafts";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { ConfigurationSummary } from "../collection/ConfigurationSummary";
import {
  makeDocument,
  type AlbumDocument,
  type DesignData,
  type DesignPhoto,
  type Placement,
} from "./document";
const AlbumPagesDialog = dynamic(() =>
  import("./AlbumPagesDialog").then((module) => module.AlbumPagesDialog),
);
const CoverPanel = dynamic(() =>
  import("./CoverPanel").then((module) => module.CoverPanel),
);
const LayoutPanel = dynamic(() =>
  import("./DesignPanels").then((module) => module.LayoutPanel),
);
const ElementsPanel = dynamic(() =>
  import("./DesignPanels").then((module) => module.ElementsPanel),
);
const ObjectPanel = dynamic(() =>
  import("./DesignPanels").then((module) => module.ObjectPanel),
);
const TextStyleLibrary = dynamic(() =>
  import("./TextStyleLibrary").then((module) => module.TextStyleLibrary),
);
const PageTextSettings = dynamic(() =>
  import("./PageTextSettings").then((module) => module.PageTextSettings),
);
const TextFormatToolbar = dynamic(() =>
  import("./TextFormatToolbar").then((module) => module.TextFormatToolbar),
);
const UploadPhotos = dynamic(() =>
  import("../collection/UploadPhotos").then((module) => module.UploadPhotos),
);

function Designer({
  id,
  initialPreview = false,
  replacePhoto,
  cartRevision,
  businessId,
  onAccessDenied,
}: {
  id: string;
  initialPreview?: boolean;
  replacePhoto?: string;
  cartRevision?: number;
  businessId?: string;
  onAccessDenied?: (error: unknown) => void;
}) {
  const [pageDialog, setPageDialog] = useState<"arrange" | "organize" | null>(
    null,
  );
  const [printReport, setPrintReport] = useState<PrintReport | null>(null);
  const [guides, setGuides] = useState(false);
  const [editGuides, setEditGuides] = useState(true);
  const [allowTrim, setAllowTrim] = useState(false);
  const [coverSlot, setCoverSlot] = useState(0);
  const [coverTextField, setCoverTextField] = useState<CoverTextField | null>(
    null,
  );
  const [coverTextEditing, setCoverTextEditing] =
    useState<CoverTextField | null>(null);
  const [printSafeMm, setPrintSafeMm] = useState<number | null>(null);
  const [cropMode, setCropMode] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const adjustmentFrame = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (adjustmentFrame.current !== null)
        cancelAnimationFrame(adjustmentFrame.current);
    },
    [],
  );
  const adjustment = useRef<{
    before: AlbumDocument;
    latest: AlbumDocument;
  } | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [mobilePanel, setMobilePanel] = useState(false);
  useEffect(() => {
    if (!focusMode) return;
    const exit = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFocusMode(false);
    };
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
  const [recovery, setRecovery] =
    useState<ReturnType<typeof readDesignDraft>>(null);
  const [draftStored, setDraftStored] = useState(false);
  const draftKey = useRef<string | null>(null);
  const retryOnReconnect = useRef(false);
  const [active, setActive] = useState(-1);
  const [slot, setSlot] = useState(0);
  const [preview, setPreview] = useState(initialPreview);
  const [editorMounted, setEditorMounted] = useState(!initialPreview);
  const [reload, setReload] = useState(0);
  const [photoRefresh, setPhotoRefresh] = useState(0);
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [tool, setTool] = useState<
    "photos" | "text" | "layout" | "elements" | "details"
  >("photos");
  const [info, setInfo] = useState<{
    scope: string;
    target: ObjectTarget;
  } | null>(null);
  const [editingText, setEditingText] = useState<{
    scope: string;
    target: ObjectTarget;
  } | null>(null);
  const [selection, setSelection] = useState<ObjectSelection | null>(null);
  const [checksOpen, setChecksOpen] = useState(!!businessId);
  const [query, setQuery] = useState("");
  const [libraryPage, setLibraryPage] = useState(0);
  const [history, setHistory] = useState<{
    past: AlbumDocument[];
    future: AlbumDocument[];
  }>({ past: [], future: [] });
  const workspace = useRef<HTMLDivElement>(null);
  const inspector = useRef<HTMLDivElement>(null);
  const inspectorFade = useScrollFade();
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = workspace.current?.animate(
      [{ opacity: 0.7 }, { opacity: 1 }],
      { duration: 200, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [preview]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = inspector.current?.animate(
      [
        { opacity: 0.7, transform: "translateY(4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 200, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [tool]);
  const locked = useRef(false);
  const mounted = useRef(false);
  const loadedRequest = useRef<string | null>(null);
  const root = businessId
    ? `/api/v1/business/${encodeURIComponent(businessId)}/albums/${encodeURIComponent(id)}`
    : `/api/studio/projects/${id}`;
  const base = `${root}/design`;
  const { session } = useStudioSession();
  const draftScope =
    session.state === "ready" ? designDraftScope(session.user.id, base) : "";
  const productId = data?.configuration.productId;
  useEffect(() => {
    if (!productId) return;
    const controller = new AbortController();
    api
      .get<{ print: { safeMm: number } | null }>(
        "/api/studio/projects/public-settings?productId=" +
          encodeURIComponent(productId),
        { signal: controller.signal },
      )
      .then((value) => {
        if (!controller.signal.aborted)
          setPrintSafeMm(value.print?.safeMm ?? null);
      })
      .catch(() => {
        /* Keep the estimated guides if print settings are unavailable. */
      });
    return () => controller.abort();
  }, [productId]);
  const backHref = businessId
    ? businessHref("/business/albums", businessId)
    : `/projects/${id}/photos`;
  const handleAccess = useCallback(
    (failure: unknown) => {
      if (businessId && accessError(failure)) onAccessDenied?.(failure);
    },
    [businessId, onAccessDenied],
  );
  useEffect(() => {
    mounted.current = true;
    const requestKey = JSON.stringify([base, draftScope, replacePhoto, reload]);
    if (loadedRequest.current === requestKey) {
      return () => { mounted.current = false; };
    }
    const controller = new AbortController();
    api
      .get<DesignData>(businessId ? base : base + "?media=indexed", {
        signal: controller.signal,
      })
      .then((value) => {
        if (controller.signal.aborted) return;
        if (businessId && (value.businessId !== businessId || !value.source))
          throw new ApiError(
            "Business album ownership could not be confirmed.",
            403,
          );
        const initial = value.document || makeDocument(value);
        const draft =
          draftScope && !value.archived ? readDesignDraft(draftScope) : null;
        const stored = value.document ? JSON.stringify(value.document) : "";
        const recoverable =
          draft &&
          (!value.document || !sameDesignDraft(draft.document, value.document))
            ? draft
            : null;
        if (draft && !recoverable)
          removeDesignDraft(draft.key, draft.updatedAt);
        loadedRequest.current = requestKey;
        setRecovery(recoverable);
        if (initial.cover.wrap) setTool("details");
        setData(value);
        if (value.processing) setPhotoRefresh((n) => n + 1);
        setDoc(initial);
        if (replacePhoto) {
          const pageIndex = coverPhotos(initial.cover).some(
            (photo) => photo.assetId === replacePhoto,
          )
            ? -1
            : initial.pages.findIndex((p) =>
                p.photos.some((photo) => photo.assetId === replacePhoto),
              );
          setActive(pageIndex);
          if (pageIndex < 0 && initial.cover.wrap) {
            setCoverSlot(
              coverPhotos(initial.cover).find(
                (photo) => photo.assetId === replacePhoto,
              )?.slot ?? 0,
            );
            setTool("photos");
          }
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
        setSaved(stored);
        retryOnReconnect.current = false;
        setError("");
        setConflict(false);
        setHistory({ past: [], future: [] });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          handleAccess(error);
          setError(errorMessage(error));
        }
      });
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [base, reload, replacePhoto, businessId, handleAccess, draftScope]);
  const loaded = !!data;
  const photoVersion = useRef("");
  const refreshPersonalPhotos = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const status = await api.get<{ version: string; processing: number }>(
          root + "/photos/status",
          { signal },
        );
        if (
          !status.version ||
          signal?.aborted ||
          photoVersion.current === status.version
        )
          return;
        const fresh = await api.get<{
          photos: DesignPhoto[];
          processing: number;
        }>(base + "/photos", { signal });
        if (signal?.aborted) return;
        photoVersion.current = status.version;
        setPhotoRefresh(fresh.processing);
        setData((value) =>
          value ? { ...value, photos: fresh.photos } : value,
        );
      } catch {
        // The editor keeps its current library while a background check is unavailable.
      }
    },
    [base, root],
  );
  usePhotoPolling(refreshPersonalPhotos, {
    enabled: loaded && !businessId && !preview,
    active: !!photoRefresh,
  });
  // Refresh only signed preview URLs; never replace an in-progress design.
  useEffect(() => {
    if (!loaded || !businessId) return;
    const controller = new AbortController();
    let refreshing = false;
    const refresh = async () => {
      if (
        document.hidden ||
        !navigator.onLine ||
        refreshing ||
        controller.signal.aborted
      )
        return;
      refreshing = true;
      try {
        const fresh = await api.get<Pick<DesignData, "photos" | "businessId" | "source">>(base + "/photos", {
          signal: controller.signal,
        });
        if (businessId && (fresh.businessId !== businessId || !fresh.source))
          throw new ApiError(
            "Business album ownership could not be confirmed.",
            403,
          );
        if (!controller.signal.aborted) {
          setData((value) =>
            value ? { ...value, photos: fresh.photos } : value,
          );
        }
      } catch (failure) {
        if (!controller.signal.aborted) handleAccess(failure);
      } finally {
        refreshing = false;
      }
    };
    const timer = setInterval(refresh, 60_000);
    // Short-lived business previews refresh on return, not while the tab is hidden.
    if (businessId) document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      if (businessId) document.removeEventListener("visibilitychange", refresh);
    };
  }, [base, loaded, businessId, handleAccess]);
  const serialized = useMemo(() => (doc ? JSON.stringify(doc) : ""), [doc]);
  const dirty = !!doc && serialized !== saved;
  useEffect(() => {
    if (!draftScope || recovery || adjusting || data?.archived || !doc) return;
    if (!dirty) {
      if (draftKey.current) removeDesignDraft(draftKey.current);
      return;
    }
    const key =
      draftKey.current ?? (draftKey.current = draftScope + crypto.randomUUID());
    setDraftStored(storeDesignDraft(key, revision, doc));
  }, [draftScope, recovery, adjusting, data?.archived, doc, dirty, revision]);
  const customerReview = useDesignReview({
    id,
    revision,
    dirty: dirty || saving,
    onReport: setPrintReport,
    enabled: preview && !!data && !businessId,
  });
  const used = useMemo(
    () =>
      new Set([
        ...(doc ? coverPhotos(doc.cover).map((photo) => photo.assetId) : []),
        ...(doc?.pages.flatMap((page) =>
          page.photos.map((photo) => photo.assetId),
        ) ?? []),
      ]),
    [doc],
  );
  const library = useMemo(
    () =>
      photoLibraryPage(
        data?.photos ?? [],
        query,
        unusedOnly,
        used,
        libraryPage,
      ),
    [data?.photos, query, unusedOnly, used, libraryPage],
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const save = useCallback(async () => {
    if (
      !doc ||
      !dirty ||
      locked.current ||
      adjustment.current ||
      conflict ||
      recovery ||
      data?.archived
    )
      return;
    locked.current = true;
    retryOnReconnect.current = false;
    setSaving(true);
    setError("");
    const snapshot = serialized;
    try {
      const result = await api.put<{ revision: number }>(base, {
        baseRevision: revision,
        document: doc,
      });
      if (mounted.current) {
        setRevision(result.revision);
        setSaved(snapshot);
        return true;
      }
    } catch (error) {
      if (mounted.current) {
        handleAccess(error);
        setError(errorMessage(error));
        if (error instanceof ApiError) {
          if (
            error.code === "STUDIO_REVISION_CONFLICT" ||
            (businessId && error.status === 409)
          )
            setConflict(true);
          retryOnReconnect.current = error.status === 0 || error.status >= 500;
        }
      }
    } finally {
      locked.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [
    base,
    doc,
    dirty,
    revision,
    conflict,
    recovery,
    businessId,
    data?.archived,
    serialized,
    handleAccess,
  ]);
  useEffect(() => {
    if (!dirty || saving || adjusting || error || conflict || recovery) return;
    const timer = setTimeout(save, 1800);
    return () => clearTimeout(timer);
  }, [dirty, saving, adjusting, error, conflict, recovery, save]);
  useEffect(() => {
    const reconnect = () => {
      if (retryOnReconnect.current || (dirty && !error)) void save();
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [dirty, error, save]);
  function openEditor() {
    setEditorMounted(true);
    setPreview(false);
  }
  function previewChange(next: AlbumDocument) {
    if (!doc || data?.archived || conflict || preview) return;
    adjustment.current ??= { before: doc, latest: doc };
    adjustment.current.latest = next;
    setAdjusting(true);
    if (adjustmentFrame.current === null)
      adjustmentFrame.current = requestAnimationFrame(() => {
        adjustmentFrame.current = null;
        if (adjustment.current) setDoc(adjustment.current.latest);
      });
  }
  function commitAdjustment() {
    const current = adjustment.current;
    if (!current) return;
    if (adjustmentFrame.current !== null)
      cancelAnimationFrame(adjustmentFrame.current);
    adjustmentFrame.current = null;
    adjustment.current = null;
    setAdjusting(false);
    if (JSON.stringify(current.before) !== JSON.stringify(current.latest))
      setHistory((value) => ({
        past: [...value.past.slice(-29), current.before],
        future: [],
      }));
    setDoc(current.latest);
  }
  function change(next: AlbumDocument) {
    if (
      !doc ||
      data?.archived ||
      conflict ||
      JSON.stringify(doc) === JSON.stringify(next)
    )
      return;
    setHistory((value) => ({
      past: [...value.past.slice(-29), doc],
      future: [],
    }));
    setDoc({
      ...next,
      cover: doc.cover.locked && next.cover.locked ? doc.cover : next.cover,
      pages: next.pages.map((p, i) =>
        doc.pages[i]?.locked && p.id === doc.pages[i].id && p.locked
          ? doc.pages[i]
          : p,
      ),
    });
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
  function place(
    photo: Placement | null,
    target = active,
    targetSlot = slot,
    live = false,
  ) {
    if (!doc || (target < 0 ? doc.cover.locked : doc.pages[target]?.locked))
      return;
    const update = live ? previewChange : change;
    if (target === -1) {
      const cover = doc.cover;
      if (!cover.wrap) {
        update({ ...doc, cover: { ...cover, photo } });
        return;
      }
      if (targetSlot >= backCoverFrames(cover.wrap).length) return;
      if (targetSlot === 0) update({ ...doc, cover: { ...cover, photo } });
      else
        update({
          ...doc,
          cover: {
            ...cover,
            wrap: {
              ...cover.wrap,
              backPhotos: placePhoto(
                cover.wrap.backPhotos ?? [],
                targetSlot,
                photo,
              ),
            },
          },
        });
    } else
      update({
        ...doc,
        pages: doc.pages.map((page, index) =>
          index !== target
            ? page
            : {
                ...page,
                photos: placePhoto(page.photos, targetSlot, photo),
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
  const objectTarget: ObjectTarget = {
    page: active,
    selection: selection || { kind: "photo", id: String(slot) },
  };
  const commands = useDesignCommands({
    doc,
    scope: base,
    target: objectTarget,
    selected: !!selection,
    editable:
      !!doc &&
      !(active === -1 && doc.cover.wrap) &&
      !preview &&
      !data?.archived &&
      !conflict &&
      !adding,
    canUndo: !!history.past.length,
    canRedo: !!history.future.length,
    onChange: change,
    onSelect: (value) => {
      if (value) selectObject(value.page, value.selection);
      else {
        setSelection(null);
        setCropMode(false);
      }
    },
    onUndo: () => moveHistory("past"),
    onRedo: () => moveHistory("future"),
    onSave: save,
    onInfo: (target) => setInfo({ scope: base, target }),
    onEdit: (target) => {
      selectObject(target.page, target.selection);
      setEditingText({ scope: base, target });
    },
  });
  if ((!doc || !data) && !error)
    return <StudioLoader label="Opening your designer" />;
  if (!doc || !data)
    return (
      <div className="project-message">
        <h1>Your design workspace</h1>
        <p role="status">{error || "Opening your photos…"}</p>
        <Link href={backHref} className="text-link">
          {businessId ? "Return to business albums" : "Return to photos"}
        </Link>
        <Button
          color="secondary"
          onPress={() => setReload((value) => value + 1)}
        >
          Try again
        </Button>
      </div>
    );
  const page = active < 0 ? null : doc.pages[active];
  const editingCover = active === -1 && !!doc.cover.wrap;
  const currentPage = page || doc.cover;
  const selectedText =
    selection?.kind === "text"
      ? currentPage.textBlocks?.find((text) => text.id === selection.id)
      : undefined;
  const editObject =
    editingText?.scope === base ? readObject(doc, editingText.target) : null;
  const editTargetPage = editingText
    ? editingText.target.page < 0
      ? doc.cover
      : doc.pages[editingText.target.page]
    : null;
  const infoObject = info?.scope === base ? readObject(doc, info.target) : null;
  const infoPhoto =
    infoObject?.kind === "photo"
      ? data.photos.find((photo) => photo.id === infoObject.value.assetId)
      : undefined;
  const infoElement =
    infoObject?.kind === "element"
      ? data.elements?.find(
          (element) => element.id === infoObject.value.assetId,
        )
      : undefined;
  function patchPage(index: number, patch: LayoutFields) {
    if (!doc) return;
    change(
      index < 0
        ? { ...doc, cover: { ...doc.cover, ...patch } }
        : {
            ...doc,
            pages: doc.pages.map((p, i) =>
              i === index ? { ...p, ...patch } : p,
            ),
          },
    );
  }
  function selectCoverText(field: CoverTextField | null) {
    setCoverTextField(field);
    setCoverTextEditing(null);
    setCropMode(false);
  }
  function editCoverText(field: CoverTextField) {
    setCoverTextField(field);
    setCoverTextEditing(field);
    setCropMode(false);
  }
  function selectObject(index: number, value: ObjectSelection) {
    selectCoverText(null);
    setActive(index);
    setSelection(value);
    if (value.kind === "photo") setSlot(Number(value.id));
  }
  function addText() {
    if (
      !doc ||
      preview ||
      data?.archived ||
      conflict ||
      adding ||
      currentPage.locked ||
      (currentPage.textBlocks?.length ?? 0) >= 20
    )
      return;
    const text = {
      id: crypto.randomUUID(),
      x: 12,
      y: 12,
      width: 76,
      height: 18,
      text: "Your words here",
      font: "sans" as const,
      fontSize: 22,
      color: "#3a2e2a",
      align: "left" as const,
    };
    patchPage(active, {
      textBlocks: [...(currentPage.textBlocks || []), text],
    });
    setSelection({ kind: "text", id: text.id });
  }
  function addTextStyle(preset: TextPreset) {
    if (!doc || !data || preview || data?.archived || conflict || adding)
      return;
    const blocks = presetTextBlocks(
      preset,
      currentPage,
      pageWidthIn(data.configuration.options),
      ratio,
    );
    if (!blocks) return;
    patchPage(active, {
      textBlocks: [...(currentPage.textBlocks ?? []), ...blocks],
    });
    selectObject(active, { kind: "text", id: blocks[0].id });
  }
  function addElement(asset: StudioElement, index = active, point?: Point) {
    if (!doc || preview || data?.archived || conflict) return;
    const page = index < 0 ? doc.cover : doc.pages[index];
    if (!page || page.locked || (page.elements?.length || 0) >= 30) return;
    if (index < 0 && doc.cover.wrap) {
      change({
        ...doc,
        cover: {
          ...doc.cover,
          wrap: { ...doc.cover.wrap, icon: "none", frontElementId: asset.id },
        },
      });
      return;
    }
    const width = 25,
      height = Math.min(
        60,
        Math.max(
          4,
          width * (asset.width ? asset.height! / asset.width : 1) * ratio,
        ),
      );
    const element = {
      id: crypto.randomUUID(),
      assetId: asset.id,
      ...constrainFrame(
        {
          x: point ? point.x - width / 2 : 65,
          y: point ? point.y - height / 2 : 8,
          width,
          height,
        },
        motionBounds(page, index < 0),
        ratio,
      ),
    };
    patchPage(index, { elements: [...(page.elements || []), element] });
    selectObject(index, { kind: "element", id: element.id });
  }
  function dropLibraryItem(item: LibraryItem, index: number, point: Point) {
    if (
      !doc ||
      preview ||
      !editable ||
      point.x < 0 ||
      point.y < 0 ||
      point.x > 100 ||
      point.y > 100
    )
      return;
    if (
      doc.cover.wrap &&
      (index === COVER_BACK_TARGET || index === COVER_ICON_TARGET)
    ) {
      if (doc.cover.locked) return;
      if (item.kind === "element" && index === COVER_ICON_TARGET) {
        const asset = data?.elements?.find((a) => a.id === item.id);
        if (asset) addElement(asset, -1);
      } else if (
        item.kind === "photo" &&
        index === COVER_BACK_TARGET &&
        data?.photos.some((p) => p.id === item.id)
      ) {
        const slot = frameAtPoint(
          [...backCoverFrames(doc.cover.wrap)],
          point,
          ratio,
        );
        if (slot >= 0) {
          setCoverSlot(slot);
          setCropMode(false);
          place({ assetId: item.id, x: 50, y: 50 }, -1, slot);
        }
      }
      return;
    }
    const page = index < 0 ? doc.cover : doc.pages[index];
    if (!page || page.locked) return;
    if (item.kind === "element") {
      const asset = data?.elements?.find((a) => a.id === item.id);
      if (asset) addElement(asset, index, point);
      return;
    }
    if (!data?.photos.some((p) => p.id === item.id)) return;
    const space = frameAtPoint(pageFrames(page, index < 0), point, ratio);
    if (space < 0) return;
    place({ assetId: item.id, x: 50, y: 50 }, index, space);
    selectObject(index, { kind: "photo", id: String(space) });
  }
  const libraryPointerDrop: LibraryPointerDrop = (item, x, y, finish) => {
    workspace.current
      ?.querySelectorAll("[data-library-drop]")
      .forEach((el) => el.removeAttribute("data-library-drop"));
    const canvas = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-page-canvas][data-drop-enabled=true]");
    if (!canvas || !workspace.current?.contains(canvas)) return;
    const rect = canvas.getBoundingClientRect(),
      index = Number(canvas.dataset.pageIndex),
      point = {
        x: ((x - rect.left) / rect.width) * 100,
        y: ((y - rect.top) / rect.height) * 100,
      };
    if (finish) dropLibraryItem(item, index, point);
    else canvas.setAttribute("data-library-drop", "true");
  };
  const size = data.configuration.options.find(
    (option) => option.kind === "dimension",
  );
  const ratio = size?.width && size.height ? size.width / size.height : 1;
  const widthIn = pageWidthIn(data.configuration.options);
  const safeGuide =
    printSafeMm !== null && widthIn > 0
      ? {
          x: Math.min(49, (printSafeMm / (widthIn * 25.4)) * 100),
          y: Math.min(49, ((printSafeMm * ratio) / (widthIn * 25.4)) * 100),
        }
      : { x: 6, y: 6 };
  const activeBackSlot = doc.cover.wrap
    ? Math.min(coverSlot, backCoverFrames(doc.cover.wrap).length - 1)
    : 0;
  const backPhoto = backCoverPhoto(doc.cover, activeBackSlot);
  const appearance =
    page?.appearance ?? (active < 0 ? doc.cover.appearance : undefined);
  function setAppearance(patch: PageAppearance) {
    if (!doc) return;
    if (patch.margin !== undefined) {
      change(changePageMargin(doc, active, patch.margin));
      return;
    }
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
  const complete = coverComplete(doc.cover) && doc.pages.every(pageComplete);
  async function enterPreview() {
    if (saving || adding) return;
    if (dirty && !(await save())) return;
    setPrintReport(null);
    setPreview(true);
    setFocusMode(false);
    setChecksOpen(false);
  }
  async function addToCart() {
    if (
      businessId ||
      locked.current ||
      !editable ||
      dirty ||
      saving ||
      !complete ||
      !printReport?.accepted ||
      printReport.revision !== revision
    )
      return;
    locked.current = true;
    setAdding(true);
    setError("");
    try {
      const destination = storefrontUrl("/cart");
      await api.post(`/api/checkout/albums/${id}`, {
        baseRevision: revision,
        cartRevision,
      });
      window.location.assign(destination);
    } catch (failure) {
      setError(errorMessage(failure));
      setAdding(false);
    } finally {
      locked.current = false;
    }
  }
  const activePageLabel = active < 0 ? "Cover" : `Page ${active + 1}`;
  const historyControls = (
    <div
      data-editor-history
      className="flex shrink-0 items-center gap-1"
      role="group"
      aria-label="Edit history"
    >
      {(
        [
          ["Undo", "past", RiArrowGoBackLine],
          ["Redo", "future", RiArrowGoForwardLine],
        ] as const
      ).map(([label, direction, Icon]) => (
        <Button
          key={direction}
          color="tertiary"
          className="min-h-9! min-w-9! rounded-lg! px-1.5! py-1! [&_[data-text]]:inline-flex [&_[data-text]]:items-center [&_[data-text]]:gap-1"
          aria-label={label}
          render={(props) => <button {...props} title={label} />}
          isDisabled={!editable || !history[direction].length}
          onPress={() => moveHistory(direction)}
        >
          <Icon className="size-4 shrink-0" aria-hidden />
          <span className="sr-only 2xl:not-sr-only">{label}</span>
        </Button>
      ))}
    </div>
  );
  const pageActions = (
    <div
      data-editor-page-actions
      className="flex shrink-0 items-center gap-1"
      role="group"
      aria-label="Album page actions"
    >
      {(
        [
          ["Organize pages", "organize", RiLayoutGridLine],
          ["Suggest arrangements", "arrange", RiShuffleLine],
        ] as const
      ).map(([label, mode, Icon]) => (
        <Button
          key={mode}
          color="secondary"
          className="min-h-8! min-w-8! rounded-full! border-accent-200! bg-accent-50! px-2! py-1! text-caption-1-medium! whitespace-nowrap text-accent-700! hover:bg-accent-100! [&_[data-text]]:inline-flex [&_[data-text]]:items-center [&_[data-text]]:gap-1"
          aria-label={label}
          render={(props) => <button {...props} title={label} />}
          isDisabled={mode === "arrange" && !editable}
          onPress={() => setPageDialog(mode)}
        >
          <Icon className="size-4 shrink-0" aria-hidden />
          <span
            className={cx(
              "sr-only",
              selectedText
                ? "@min-[72rem]:not-sr-only"
                : "@min-[63rem]:not-sr-only",
            )}
          >
            {label}
          </span>
        </Button>
      ))}
    </div>
  );
  return (
    <div
      className={cx(
        "designer book-designer motion-safe:starting:opacity-0 motion-safe:transition-opacity motion-safe:duration-200",
        focusMode && "focus-mode",
        preview && "is-preview-mode",
        !businessId &&
          "bg-background-secondary-default text-text-primary [&_.book-desk]:bg-background-secondary-default! [&_.book-desk]:bg-none! [&_.book-library]:border-separator-border! [&_.book-library]:bg-background-primary-default! [&_.editor-tool-tabs]:border-separator-border! [&_.editor-tool-tabs]:bg-background-primary-default! [&_.editor-progress]:border-separator-border! [&_.editor-progress]:bg-background-primary-default! [&_.page-strip]:border-separator-border! [&_.page-strip]:bg-background-primary-default! [&_.draft-note]:bg-background-secondary-default! [&_.draft-note]:text-text-tertiary!",
      )}
    >
      {!businessId ? (
        <DesignerHeader
          title={data.title}
          pageCount={data.pageCount}
          activePageLabel={activePageLabel}
          historyControls={historyControls}
          preview={preview}
          backHref={backHref}
          dirty={dirty}
          saving={saving}
          archived={data.archived}
          focusMode={focusMode}
          adding={adding}
          editable={editable}
          onUnsavedBack={() =>
            setError("Save your changes before returning to your photos.")
          }
          onFocus={() => setFocusMode(!focusMode)}
          onSave={save}
          onPreview={enterPreview}
          onEdit={() => {
            openEditor();
            setPrintReport(null);
            setChecksOpen(false);
          }}
          onReview={() => setChecksOpen(true)}
        />
      ) : (
        <div className="designer-top">
          <div className="designer-identity">
            <Link
              className="text-link"
              href={backHref}
              onClick={(event) => {
                if (dirty) {
                  event.preventDefault();
                  setError(
                    "Save your changes before returning to your photos.",
                  );
                }
              }}
            >
              {businessId ? "← Business albums" : "← Your photos"}
            </Link>
            <header className="project-heading">
              <h1>{data.title}</h1>
              <p>
                {size?.width && size.height
                  ? `${size.width} × ${size.height} ${size.unit || "in"} · `
                  : ""}
                {data.pageCount} pages
                {!preview && (
                  <span className="tool-modes">
                    {" "}
                    {"·"} {activePageLabel}
                  </span>
                )}
              </p>
            </header>
          </div>
          <div className="designer-save">
            {!preview && historyControls}
            <Button
              color="tertiary"
              aria-pressed={focusMode}
              onPress={() => {
                setFocusMode(!focusMode);
              }}
            >
              {focusMode ? "Exit focus view" : "Focus view"}
            </Button>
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
            <Button
              color={preview ? "secondary" : "primary"}
              onPress={() => {
                setPreview(!preview);
                setFocusMode(false);
                if (!preview) setChecksOpen(true);
              }}
            >
              {preview ? "Back to editing" : "Preview book"}
            </Button>
          </div>
        </div>
      )}
      {businessId && (
        <div className="editor-progress">
          <BusinessAlbumSteps current={preview ? "Preview" : "Design"} />
          {preview && (
            <Button
              color="tertiary"
              aria-expanded={checksOpen}
              onPress={() => setChecksOpen(!checksOpen)}
            >
              {checksOpen ? "Hide checks" : "Show checks"}
            </Button>
          )}
        </div>
      )}
      {businessId && data.source && (
        <p className="business-album-provenance">
          {data.source.clientName} · {data.source.photoCount} confirmed photos ·
          selection v{data.source.selectionVersion}.{" "}
          {preview
            ? "Digital preview only. Client design approval and business ordering are not available yet."
            : "The final selection is preserved; no new photo uploads are needed."}
        </p>
      )}
      {preview && !businessId && (!complete || dirty || saving) && (
        <p className="project-feedback">
          {!complete
            ? "Fill every numbered page before adding your album to the cart."
            : dirty || saving
              ? "Your latest changes must finish saving before you add this album."
              : "Review your design checks, then continue to your cart on Albumo."}
        </p>
      )}

      {error && (
        <div className="project-feedback" role="alert">
          <p>{error}</p>
          {dirty && draftStored && (
            <p>Your changes are saved on this device.</p>
          )}
          {conflict && (
            <>
              <p>
                {draftStored
                  ? "Review the latest saved version and choose which design to keep."
                  : "Your edits are still here. This browser could not store a recovery draft."}
              </p>
              <Button
                color="secondary"
                onPress={() => setReload((value) => value + 1)}
              >
                {draftStored ? "Review recovery options" : "Load saved version"}
              </Button>
            </>
          )}
        </div>
      )}
      {recovery && (
        <Modal
          isOpen
          onOpenChange={() => {}}
          isDismissable={false}
          isKeyboardDismissDisabled
          aria-label="Recover design"
        >
          <ModalHeader title="Recover design" />
          <ModalBody>
            <p>
              {recovery.revision === revision
                ? "This device has unsaved edits for this album."
                : "This device has unsaved edits and the album has a newer saved version. Restoring your edits will replace the newer design when it saves."}
            </p>
          </ModalBody>
          <ModalFooter>
            <Button
              color="secondary"
              onPress={() => {
                removeDesignDraft(recovery.key, recovery.updatedAt);
                setRecovery(null);
              }}
            >
              Keep saved design
            </Button>
            <Button
              onPress={() => {
                draftKey.current = draftScope + crypto.randomUUID();
                const stored = storeDesignDraft(
                  draftKey.current,
                  revision,
                  recovery.document,
                );
                if (stored) removeDesignDraft(recovery.key, recovery.updatedAt);
                setDraftStored(stored);
                setDoc(recovery.document);
                setRecovery(null);
                if (preview) openEditor();
              }}
            >
              Restore my edits
            </Button>
          </ModalFooter>
        </Modal>
      )}
      <div
        className={cx(
          "book-workspace",
          preview && "is-preview",
          preview && (!businessId || !checksOpen) && "checks-closed",
        )}
      >
        {editorMounted && (
          <aside
            className={cx(
              "book-library",
              !mobilePanel && "mobile-panel-closed",
              preview && "hidden!",
            )}
            hidden={preview}
            inert={preview}
            aria-hidden={preview || undefined}
            aria-label="Album editing tools"
          >
            <nav className="editor-tool-tabs" aria-label="Editing panels">
              {(
                [
                  [
                    "photos",
                    "Photos",
                    "M3 3h18v18H3z M3 16l5-5 4 4 3-3 6 6 M8 7h.01",
                  ],
                  ["text", "Text", "M5 5h14 M12 5v15 M8 20h8 M5 5v3 M19 5v3"],
                  ["layout", "Layouts", "M3 3h18v18H3z M3 10h18 M11 10v11"],
                  [
                    "elements",
                    "Elements",
                    "M12 3l3 6 6 3-6 3-3 6-3-6-6-3 6-3z",
                  ],
                  [
                    "details",
                    "Book",
                    "M12 5v16 M12 5C8 2 4 3 2 4v16c4-2 7-1 10 1 3-2 6-3 10-1V4c-2-1-6-2-10 1",
                  ],
                ] as const
              ).map(([value, label, icon]) => (
                <Button
                  key={value}
                  color={tool === value ? "primary" : "tertiary"}
                  aria-pressed={tool === value}
                  onPress={() => {
                    setMobilePanel(tool === value ? !mobilePanel : true);
                    setTool(value);
                    if (value === "layout") setSelection(null);
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={icon} />
                  </svg>
                  {label}
                </Button>
              ))}
            </nav>
            <div className="mobile-tool-panel relative min-h-0 min-w-0">
              <div
                ref={inspector}
                onScroll={inspectorFade.onScroll}
                className={cx(
                  "editor-inspector design-controls h-full!",
                  `panel-${tool}`,
                )}
              >
                <div className="inspector-heading">
                  <h2>
                    {tool === "photos"
                      ? "Your photos"
                      : tool === "text"
                        ? "Text"
                        : tool === "layout"
                          ? "Layouts"
                          : tool === "elements"
                            ? "Elements"
                            : "Your album"}
                  </h2>
                  <span>
                    {tool === "photos"
                      ? data.photos.length
                      : active < 0
                        ? "Cover"
                        : `Page ${active + 1}`}
                  </span>
                </div>
                {tool === "layout" && !editingCover && (
                  <LayoutPanel
                    doc={doc}
                    active={active}
                    photos={data.photos}
                    ratio={ratio}
                    disabled={!editable}
                    onChange={(next) => {
                      change(next);
                      setSelection(null);
                      setSlot(0);
                    }}
                  />
                )}
                {tool === "elements" && (
                  <ElementsPanel
                    disabled={
                      !editable ||
                      currentPage.locked ||
                      (currentPage.elements?.length || 0) >= 30
                    }
                    onTouchDrag={libraryPointerDrop}
                    onAsset={(asset) =>
                      setData((value) =>
                        value
                          ? {
                              ...value,
                              elements: [
                                ...(value.elements || []).filter(
                                  (a) => a.id !== asset.id,
                                ),
                                asset,
                              ],
                            }
                          : value,
                      )
                    }
                    onAdd={addElement}
                  />
                )}
                {tool === "text" && !editingCover && (
                  <Button
                    color="primary"
                    className="mb-4 min-h-11! w-full"
                    isDisabled={
                      !editable ||
                      currentPage.locked ||
                      (currentPage.textBlocks?.length || 0) >= 20
                    }
                    onPress={addText}
                  >
                    Add text box
                  </Button>
                )}
                {tool === "text" &&
                  !editingCover &&
                  selection?.kind === "text" && (
                    <ObjectPanel
                      page={currentPage}
                      selection={selection}
                      disabled={!editable || !!currentPage.locked}
                      onPatch={(patch) => patchPage(active, patch)}
                    />
                  )}
                {tool === "text" && !editingCover && (
                  <div className="my-4">
                    <TextStyleLibrary
                      disabled={!editable || !!currentPage.locked}
                      remaining={20 - (currentPage.textBlocks?.length ?? 0)}
                      onAdd={addTextStyle}
                    />
                  </div>
                )}
                {tool === "details" && !preview && (
                  <CoverPanel
                    cover={doc.cover}
                    photos={data.photos}
                    disabled={!editable || !!doc.cover.locked}
                    onChange={(cover) => change({ ...doc, cover })}
                    onShowCover={() => {
                      setActive(-1);
                      setSelection(null);
                      selectCoverText(null);
                    }}
                  />
                )}
                {editingCover && tool !== "details" && (
                  <p className="text-body-2-regular text-text-secondary">
                    {tool === "photos"
                      ? "Choose a back cover frame, then add a photo."
                      : tool === "elements"
                        ? "Choose an illustration to replace the front cover icon."
                        : "Select cover text to format it. Double-click to edit the words."}
                  </p>
                )}
                <div hidden={tool !== "details"} className="mt-4">
                  <ConfigurationSummary value={data.configuration} />
                  <Link
                    className="text-link"
                    href={backHref}
                    onClick={(event) => {
                      if (dirty) {
                        event.preventDefault();
                        setError(
                          "Save your changes before returning to your photos.",
                        );
                      }
                    }}
                  >
                    {businessId
                      ? "Return to business albums →"
                      : "Manage photos & sharing →"}
                  </Link>
                </div>
                <div
                  hidden={
                    editingCover ||
                    (tool !== "text" && tool !== "details") ||
                    (tool === "text" && !!selectedText)
                  }
                  className="mt-4"
                >
                  <PageTextSettings
                    key={active}
                    cover={active < 0}
                    text={page?.caption ?? doc.cover.title}
                    appearance={appearance}
                    disabled={!editable || !!currentPage.locked}
                    onText={(value) =>
                      change(
                        active < 0
                          ? { ...doc, cover: { ...doc.cover, title: value } }
                          : {
                              ...doc,
                              pages: doc.pages.map((p, index) =>
                                index === active ? { ...p, caption: value } : p,
                              ),
                            },
                      )
                    }
                    onAppearance={setAppearance}
                  />
                  {tool === "details" && page && (
                    <div className="mt-3 flex flex-wrap gap-2">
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
                  )}
                </div>

                <div className="library-drawer" hidden={tool !== "photos"}>
                  {!businessId && (
                    <details className="library-upload">
                      <summary>+ Add photos</summary>
                      <UploadPhotos
                        projectId={id}
                        disabled={!editable || preview}
                        onComplete={() => setPhotoRefresh((value) => value + 1)}
                      />
                    </details>
                  )}
                  <Input
                    label="Find a photo"
                    value={query}
                    onChange={(value) => {
                      setQuery(value);
                      setLibraryPage(0);
                    }}
                    placeholder="Search filename"
                  />
                  <label className="unused-filter">
                    <input
                      type="checkbox"
                      checked={unusedOnly}
                      onChange={(event) => {
                        setUnusedOnly(event.target.checked);
                        setLibraryPage(0);
                      }}
                    />{" "}
                    Unused only (
                    {data.photos.filter((photo) => !used.has(photo.id)).length})
                  </label>
                  <p className="library-hint">
                    Select a space, then choose a photo.
                  </p>
                  <div className="library-photos">
                    {library.items.map((photo) => (
                      <LibraryTile
                        key={photo.id}
                        className="relative"
                        item={{ kind: "photo", id: photo.id }}
                        disabled={!editable || preview}
                        onTouchDrag={libraryPointerDrop}
                      >
                        <button
                          type="button"
                          disabled={!editable}
                          aria-label={`Place ${photo.filename}`}
                          title={photo.filename}
                          className="w-full"
                          draggable={editable}
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = "copy";
                            event.dataTransfer.setData(
                              "application/albumo-photo",
                              photo.id,
                            );
                          }}
                          onClick={() => {
                            place(
                              { assetId: photo.id, x: 50, y: 50 },
                              active,
                              editingCover ? activeBackSlot : slot,
                            );
                            setCropMode(false);
                          }}
                        >
                          <PrivatePhoto
                            src={photo.previewUrl}
                            rendition="thumbnail"
                            alt={photo.filename}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            referrerPolicy="no-referrer"
                          />
                          {used.has(photo.id) && (
                            <span aria-label="Used in book">✓</span>
                          )}
                        </button>
                      </LibraryTile>
                    ))}
                  </div>
                  {!library.total && <p role="status">No matching photos.</p>}
                  {library.pages > 1 && (
                    <nav
                      className="library-pagination"
                      aria-label="Photo library pages"
                    >
                      <Button
                        color="tertiary"
                        isDisabled={library.page === 0}
                        onPress={() => setLibraryPage(library.page - 1)}
                      >
                        Previous photos
                      </Button>
                      <span role="status">
                        {library.page + 1} / {library.pages} · {library.total}{" "}
                        photos
                      </span>
                      <Button
                        color="tertiary"
                        isDisabled={library.page + 1 === library.pages}
                        onPress={() => setLibraryPage(library.page + 1)}
                      >
                        Next photos
                      </Button>
                    </nav>
                  )}
                </div>
              </div>
              <ScrollFade
                progress={inspectorFade.progress}
                surfaceClassName="from-background-primary-default"
              />
            </div>
          </aside>
        )}
        <div className="book-desk @container" ref={workspace}>
          {!preview && editingCover && doc.cover.wrap && coverTextField && (
            <TextFormatToolbar
              key={coverTextField}
              label={COVER_TEXT_LABELS[coverTextField] + " formatting"}
              text={coverTextFormat(doc.cover.wrap, coverTextField)}
              size={{ unit: "%", min: 50, max: 150, step: 5 }}
              disabled={!editable || !!doc.cover.locked}
              onEdit={() => editCoverText(coverTextField)}
              pageActions={pageActions}
              end={
                <Button
                  color="tertiary"
                  className="min-h-8! px-2!"
                  aria-label="Done formatting cover text"
                  onPress={() => selectCoverText(null)}
                >
                  Done
                </Button>
              }
              onChange={(patch) => {
                const wrap = doc.cover.wrap;
                if (!wrap) return;
                change({
                  ...doc,
                  cover: {
                    ...doc.cover,
                    wrap: {
                      ...wrap,
                      textStyles: {
                        ...wrap.textStyles,
                        [coverTextField]: {
                          ...wrap.textStyles?.[coverTextField],
                          ...patch,
                        },
                      },
                    },
                  },
                });
              }}
            />
          )}
          {!preview && editingCover && doc.cover.wrap && !coverTextField && (
            <div
              role="toolbar"
              aria-label="Back cover controls"
              className="flex shrink-0 flex-wrap items-end gap-1.5 border-b border-separator-border bg-background-primary-default px-2 py-1.5 2xl:px-3"
            >
              <Select
                label="Back cover layout"
                size="sm"
                triggerClassName="min-h-8!"
                selectedKey={
                  doc.cover.wrap.backLayout ??
                  (doc.cover.photo ? "single" : "icon")
                }
                isDisabled={!editable || doc.cover.locked}
                onSelectionChange={(key) => {
                  const wrap = doc.cover.wrap;
                  if (!wrap || key === null) return;
                  const backLayout = BACK_COVER_LAYOUT_IDS.find(
                    (id) => id === key,
                  );
                  const length = backCoverFrames({ backLayout }).length;
                  setCoverSlot(0);
                  setCropMode(false);
                  change({
                    ...doc,
                    cover: {
                      ...doc.cover,
                      photo: backLayout ? doc.cover.photo : null,
                      wrap: {
                        ...wrap,
                        backLayout,
                        backPhotos: backLayout
                          ? wrap.backPhotos?.filter(
                              (photo) => (photo.slot ?? 0) < length,
                            )
                          : undefined,
                      },
                    },
                  });
                }}
              >
                <SelectItem id="icon">Icon or blank</SelectItem>
                {BACK_COVER_LAYOUT_IDS.map((key) => (
                  <SelectItem key={key} id={key}>
                    {BACK_COVER_LAYOUTS[key].label}
                  </SelectItem>
                ))}
              </Select>
              <Button
                color="secondary"
                className="min-h-8! px-2!"
                isDisabled={!editable || doc.cover.locked}
                onPress={() => setTool("photos")}
              >
                Choose photos
              </Button>
              {backPhoto && (
                <Button
                  color={cropMode ? "primary" : "secondary"}
                  className="min-h-8! px-2!"
                  isDisabled={!editable || doc.cover.locked}
                  onPress={() => setCropMode((value) => !value)}
                >
                  {cropMode ? "Finish crop" : "Crop back photo"}
                </Button>
              )}
              {backPhoto && cropMode && (
                <BackCoverCropControls
                  key={activeBackSlot}
                  photo={backPhoto}
                  disabled={!editable || !!doc.cover.locked}
                  onChange={(photo) => place(photo, -1, activeBackSlot)}
                  onPreview={(photo) => place(photo, -1, activeBackSlot, true)}
                  onCommit={commitAdjustment}
                />
              )}
              <div className="ms-auto">{pageActions}</div>
            </div>
          )}
          {!preview && !editingCover && selectedText && (
            <TextFormatToolbar
              key={selectedText.id}
              text={selectedText}
              position={
                <PositionTools
                  frame={selectedText}
                  ratio={ratio}
                  disabled={!editable || !!currentPage.locked}
                  bounds={motionBounds(
                    currentPage,
                    active < 0,
                    false,
                    allowTrim,
                  )}
                  onChange={(patch) =>
                    change(
                      updateObjectFrame(
                        doc,
                        {
                          page: active,
                          selection: { kind: "text", id: selectedText.id },
                        },
                        patch,
                        ratio,
                        allowTrim,
                      ),
                    )
                  }
                  onPreview={(patch) =>
                    previewChange(
                      updateObjectFrame(
                        doc,
                        {
                          page: active,
                          selection: { kind: "text", id: selectedText.id },
                        },
                        patch,
                        ratio,
                        allowTrim,
                      ),
                    )
                  }
                  onCommit={commitAdjustment}
                />
              }
              disabled={!editable || !!currentPage.locked}
              actions={commands}
              pageActions={pageActions}
              onChange={(patch) =>
                patchPage(active, {
                  textBlocks: currentPage.textBlocks?.map((text) =>
                    text.id === selectedText.id ? { ...text, ...patch } : text,
                  ),
                })
              }
            />
          )}
          {!preview && !editingCover && !selectedText && (
            <EditingToolbar
              key={`${active}-${selection?.kind || "page"}-${selection?.id || ""}`}
              doc={doc}
              index={active}
              selection={selection}
              elements={data.elements}
              disabled={!editable}
              actions={commands}
              pageActions={pageActions}
              ratio={ratio}
              allowTrim={allowTrim}
              onPreviewChange={previewChange}
              onCommitAdjustment={commitAdjustment}
              cropMode={cropMode}
              onCropMode={setCropMode}
              onChange={change}
              onDeselect={() => {
                setSelection(null);
                setSlot(0);
              }}
              onToggleLock={() =>
                patchPage(active, { locked: !currentPage.locked })
              }
            />
          )}
          {preview && !businessId && (
            <PreviewDetails
              configuration={data.configuration}
              pageCount={doc.pages.length}
              review={customerReview}
              onSelect={(page, slot) => {
                setActive(page);
                setSlot(slot);
                if (doc.cover.wrap && page === -1) {
                  setCoverSlot(slot);
                  setTool("photos");
                }
                openEditor();
              }}
            />
          )}
          {pageDialog && (
            <AlbumPagesDialog
              key={pageDialog}
              mode={pageDialog}
              document={doc}
              photos={data.photos}
              elements={data.elements}
              ratio={ratio}
              widthIn={widthIn}
              active={active}
              editable={editable}
              onClose={() => setPageDialog(null)}
              onJump={(index) => {
                setActive(index);
                setSelection(null);
                setSlot(0);
                selectCoverText(null);
                setPageDialog(null);
              }}
              onApply={(pages, index) => {
                change({ ...doc, pages });
                setActive(index);
                setSelection(null);
                setSlot(0);
                selectCoverText(null);
              }}
            />
          )}
          <BookSpread
            document={doc}
            cropMode={cropMode}
            onCropMode={setCropMode}
            onLibraryDrop={dropLibraryItem}
            photos={data.photos}
            elements={data.elements || []}
            selection={selection}
            onObjectSelect={selectObject}
            onPagePatch={patchPage}
            actions={commands}
            active={active}
            slot={slot}
            ratio={ratio}
            widthIn={widthIn}
            preview={preview}
            editable={editable}
            coverEdit={
              editable && !doc.cover.locked
                ? {
                    textField: coverTextField,
                    editingText: coverTextEditing,
                    onSelectText: selectCoverText,
                    onEditText: editCoverText,
                    onFinishText: (field) =>
                      setCoverTextEditing((current) =>
                        current === field ? null : current,
                      ),
                    slot: activeBackSlot,
                    crop: cropMode,
                    onSelect: (slot, openLibrary) => {
                      setCoverSlot(slot);
                      selectCoverText(null);
                      if (openLibrary) setTool("photos");
                    },
                    onCrop: setCropMode,
                    onPhoto: (photo, slot) => place(photo, -1, slot),
                    onChange: (cover) => change({ ...doc, cover }),
                    onElements: () => {
                      selectCoverText(null);
                      setTool("elements");
                    },
                    onDrop: dropLibraryItem,
                  }
                : undefined
            }
            allowTrim={allowTrim}
            onTrimChange={setAllowTrim}
            onToggleGuides={() => setEditGuides((value) => !value)}
            estimatedGuide={printSafeMm === null}
            guides={
              !preview
                ? editGuides
                  ? safeGuide
                  : undefined
                : guides && printReport?.profile
                  ? {
                      x:
                        (printReport.profile.safeMm / printReport.widthMm) *
                        100,
                      y:
                        (printReport.profile.safeMm / printReport.heightMm) *
                        100,
                    }
                  : undefined
            }
            onSelect={(page, space) => {
              selectObject(page, { kind: "photo", id: String(space) });
            }}
            onPlace={place}
          />
          <p className="draft-note">
            Digital preview. Final print proof is confirmed separately.
          </p>
        </div>
        {preview && businessId && (
          <aside
            className="preview-inspector"
            aria-label="Review and approve"
            hidden={!checksOpen}
          >
            {preview && (
              <PrintChecks
                id={id}
                businessId={businessId}
                onAccessDenied={onAccessDenied}
                revision={revision}
                dirty={dirty || saving}
                onReport={setPrintReport}
                onSelect={(page, slot) => {
                  setActive(page);
                  setSlot(slot);
                  openEditor();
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
                Show safe margins ({printReport.bleedWidthMm.toFixed(1)} x{" "}
                {printReport.bleedHeightMm.toFixed(1)} mm including bleed)
              </label>
            )}
            <ConfigurationSummary value={data.configuration} />
          </aside>
        )}
      </div>
      <Modal
        isOpen={!preview && !!infoObject}
        onOpenChange={(open) => {
          if (!open) setInfo(null);
        }}
        size="sm"
      >
        <ModalHeader title="Object information" />
        <ModalBody>
          <dl className="grid gap-3 text-body-2-regular text-text-secondary">
            <div>
              <dt className="text-text-tertiary">Type</dt>
              <dd className="capitalize text-text-primary">
                {infoObject?.kind}
              </dd>
            </div>
            <div>
              <dt className="text-text-tertiary">Page</dt>
              <dd className="text-text-primary">
                {info && info.target.page < 0
                  ? "Cover"
                  : `Page ${(info?.target.page ?? 0) + 1}`}
              </dd>
            </div>
            {infoPhoto && (
              <>
                <div>
                  <dt className="text-text-tertiary">Photo</dt>
                  <dd className="break-words text-text-primary">
                    {infoPhoto.filename}
                  </dd>
                </div>
                <div>
                  <dt className="text-text-tertiary">Original dimensions</dt>
                  <dd>
                    {infoPhoto.width} x {infoPhoto.height} pixels
                  </dd>
                </div>
              </>
            )}
            {infoElement && (
              <>
                <div>
                  <dt className="text-text-tertiary">Name</dt>
                  <dd className="text-text-primary">{infoElement.name}</dd>
                </div>
                <div>
                  <dt className="text-text-tertiary">Original dimensions</dt>
                  <dd>
                    {infoElement.width} x {infoElement.height} pixels
                  </dd>
                </div>
              </>
            )}
            {infoObject?.kind === "text" && (
              <div>
                <dt className="text-text-tertiary">Text</dt>
                <dd>
                  {infoObject.value.text.length} characters /{" "}
                  {infoObject.value.fontSize} pt
                </dd>
              </div>
            )}
          </dl>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onPress={() => setInfo(null)}>
            Done
          </Button>
        </ModalFooter>
      </Modal>
      <Modal
        isOpen={!preview && editObject?.kind === "text"}
        onOpenChange={(open) => {
          if (!open) setEditingText(null);
        }}
        size="sm"
      >
        <ModalHeader title="Edit text" />
        <ModalBody>
          {editObject?.kind === "text" && editingText && (
            <div data-studio-text-editor>
              <Textarea
                label="Text"
                autoFocus
                rows={5}
                maxLength={1500}
                value={editObject.value.text}
                isDisabled={!editable || !!editTargetPage?.locked}
                onChange={(text) =>
                  patchPage(editingText.target.page, {
                    textBlocks: editTargetPage?.textBlocks?.map((t) =>
                      t.id === editObject.value.id ? { ...t, text } : t,
                    ),
                  })
                }
              />
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button onPress={() => setEditingText(null)}>Done</Button>
        </ModalFooter>
      </Modal>
      {!businessId && preview && (
        <CustomerApproval
          title={data.title}
          open={checksOpen}
          onOpenChange={setChecksOpen}
          adding={adding}
          canContinue={
            editable && !dirty && !saving && complete && !!printReport?.accepted
          }
          onContinue={addToCart}
          revision={revision}
          cartRevision={cartRevision}
          review={customerReview}
          error={error}
        />
      )}
    </div>
  );
}
export function AlbumDesigner({
  id,
  initialPreview = false,
  replacePhoto,
  cartRevision,
  businessId,
  onAccessDenied,
}: {
  id: string;
  initialPreview?: boolean;
  replacePhoto?: string;
  cartRevision?: number;
  businessId?: string;
  onAccessDenied?: (error: unknown) => void;
}) {
  return (
    <SessionGate>
      <DesignMediaProvider key={id}>
        <Designer
          key={`${id}-${initialPreview}`}
          id={id}
          initialPreview={initialPreview}
          replacePhoto={replacePhoto}
          cartRevision={cartRevision}
          businessId={businessId}
          onAccessDenied={onAccessDenied}
        />
      </DesignMediaProvider>
    </SessionGate>
  );
}
