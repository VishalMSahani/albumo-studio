"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { StudioLoader } from "@/components/StudioLoader";
import {
  SessionGate,
  useStudioSession,
} from "@/features/session/SessionProvider";
import { api, errorMessage } from "@/lib/api-client";
import { storefrontUrl } from "@/lib/config";
import { DesignMediaProvider } from "../collection/design-media";
import { BookSpread } from "./BookSpread";
import { CustomerApproval } from "./CustomerApproval";
import { DesignerHeader } from "./DesignerHeader";
import { PreviewDetails } from "./PreviewDetails";
import { useDesignReview } from "./PrintChecks";
import { coverComplete, coverPhotos } from "./cover-model";
import type { DesignData } from "./document";
import { pageComplete, photoAt } from "./layout-model";
import { pageWidthIn } from "./page-appearance";
import "./book-workspace.css";

export type PreviewBootstrap = { user: { id: string }; design: DesignData };
const ignoreReport = () => {};

function SavedPreview({
  id,
  cartRevision,
  initial,
}: {
  id: string;
  cartRevision?: number;
  initial?: DesignData;
}) {
  const router = useRouter();
  const [data, setData] = useState<DesignData | null>(initial ?? null);
  const [error, setError] = useState("");
  const [cartError, setCartError] = useState("");
  const [reload, setReload] = useState(0);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const locked = useRef(false);
  const root = `/api/studio/projects/${id}`;
  const editHref = `/projects/${id}/edit`;
  useEffect(() => {
    if (initial && !reload) return;
    const controller = new AbortController();
    void api
      .get<DesignData>(root + "/design?media=indexed", {
        signal: controller.signal,
      })
      .then((design) => {
        if (controller.signal.aborted) return;
        setData(design);
        setError("");
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [initial, reload, root]);
  const revision = data?.revision ?? 0;
  const review = useDesignReview({
    id,
    revision,
    dirty: false,
    onReport: ignoreReport,
    enabled: !!data?.document,
  });
  if (!data) {
    return error ? (
      <div className="project-message" role="alert">
        <p>{error}</p>
        <Button onPress={() => setReload((value) => value + 1)}>
          Try again
        </Button>
      </div>
    ) : (
      <StudioLoader label="Opening your preview" />
    );
  }
  const doc = data.document;
  if (!doc)
    return (
      <div className="project-message">
        <h1>{data.title}</h1>
        <p>Save your design before opening the preview.</p>
        <Button onPress={() => router.push(editHref)}>Open editor</Button>
      </div>
    );
  const editable = !data.archived;
  const complete = coverComplete(doc.cover) && doc.pages.every(pageComplete);
  const canContinue = editable && complete && !!review.report?.accepted;
  const size = data.configuration.options.find(
    (option) => option.kind === "dimension",
  );
  const ratio = size?.width && size.height ? size.width / size.height : 1;
  async function addToCart() {
    if (!canContinue || locked.current) return;
    locked.current = true;
    setAdding(true);
    setCartError("");
    try {
      await api.post(`/api/checkout/albums/${id}`, {
        baseRevision: revision,
        cartRevision,
      });
      window.location.assign(storefrontUrl("/cart"));
    } catch (failure) {
      setCartError(errorMessage(failure));
      setAdding(false);
    } finally {
      locked.current = false;
    }
  }
  return (
    <div className="book-designer is-preview-mode" data-saved-book-preview>
      <DesignerHeader
        title={data.title}
        pageCount={doc.pages.length}
        activePageLabel=""
        historyControls={null}
        preview
        backHref={`/projects/${id}/photos`}
        dirty={false}
        saving={false}
        archived={data.archived}
        focusMode={false}
        adding={adding}
        editable={editable}
        onUnsavedBack={() => {}}
        onFocus={() => {}}
        onSave={async () => {}}
        onPreview={async () => {}}
        onReview={() => setOpen(true)}
        onEdit={() => router.push(editHref)}
      />
      {!complete && (
        <p className="project-feedback">
          Fill every numbered page before adding your album to the cart.
        </p>
      )}
      <div className="book-workspace is-preview checks-closed">
        <div className="book-desk">
          <PreviewDetails
            configuration={data.configuration}
            pageCount={doc.pages.length}
            review={review}
            onSelect={(page, slot) => {
              const photo =
                page < 0
                  ? coverPhotos(doc.cover).find(
                      (photo, index) => (photo.slot ?? index) === slot,
                    )
                  : doc.pages[page] && photoAt(doc.pages[page].photos, slot);
              router.push(
                photo
                  ? editHref + "?photo=" + encodeURIComponent(photo.assetId)
                  : editHref,
              );
            }}
          />
          <BookSpread
            document={doc}
            photos={data.photos}
            elements={data.elements}
            active={active}
            slot={0}
            ratio={ratio}
            widthIn={pageWidthIn(data.configuration.options)}
            preview
            editable={false}
            onSelect={setActive}
            onPlace={() => {}}
          />
          <p className="draft-note">
            Digital preview. Final print proof is confirmed separately.
          </p>
        </div>
      </div>
      <CustomerApproval
        title={data.title}
        open={open}
        onOpenChange={setOpen}
        adding={adding}
        canContinue={canContinue}
        onContinue={addToCart}
        revision={revision}
        cartRevision={cartRevision}
        review={review}
        error={cartError}
      />
    </div>
  );
}

export function SavedBookPreview({
  id,
  cartRevision,
  initial,
}: {
  id: string;
  cartRevision?: number;
  initial?: PreviewBootstrap;
}) {
  const { session } = useStudioSession();
  const design =
    initial &&
    (session.state === "loading" ||
      (session.state === "ready" && session.user.id === initial.user.id))
      ? initial.design
      : undefined;
  return (
    <SessionGate initialUser={initial?.user}>
      <DesignMediaProvider key={id}>
        <SavedPreview
          key={id}
          id={id}
          cartRevision={cartRevision}
          initial={design}
        />
      </DesignMediaProvider>
    </SessionGate>
  );
}
