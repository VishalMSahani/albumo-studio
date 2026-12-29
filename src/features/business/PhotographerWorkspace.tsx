"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PhotographerProfileContext } from "../../../../packages/business-contracts/index";
import { Button } from "@/components/base/buttons/button";
import { ApiError, errorMessage } from "@/lib/api-client";
import { accessError, businessApi, businessHref } from "./api";
import {
  BusinessLoading,
  BusinessNotice,
  useBusiness,
} from "./BusinessProvider";
import { PhotographerProfileForm } from "./PhotographerProfileForm";
import { ProfileDetails } from "./ProfileDetails";
import { createGalleryApi } from "@/features/galleries/api";
import type { GallerySummary } from "../../../../packages/gallery-contracts/index";

export function PhotographerWorkspace({
  mode,
}: {
  mode: "overview" | "setup" | "settings";
}) {
  const { business } = useBusiness();
  if (mode === "overview" && business.status === "PENDING_SETUP")
    return (
      <BusinessNotice title="Complete your business setup">
        <p>
          Your photographer application is approved. Add contact and billing
          details, then activate your business.
        </p>
        <Link
          className="business-link-button"
          href={businessHref("/business/onboarding", business.businessId)}
        >
          Complete setup
        </Link>
      </BusinessNotice>
    );
  if (mode === "setup" && business.status === "ACTIVE")
    return (
      <BusinessNotice title="Your business is active">
        <p>
          Setup is complete. Use the workspace to review your business details.
        </p>
        <Link
          className="business-link-button"
          href={businessHref("/business", business.businessId)}
        >
          Open workspace
        </Link>
      </BusinessNotice>
    );
  return <ProfileResource mode={mode} />;
}

function ProfileResource({
  mode,
}: {
  mode: "overview" | "setup" | "settings";
}) {
  const { business, updateBusiness, invalidate } = useBusiness();
  const [context, setContext] = useState<PhotographerProfileContext | null>(
    null,
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const mounted = useRef(false);
  const id = business.businessId;
  const load = useCallback(
    (signal?: AbortSignal) => {
      return businessApi
        .profile(id, signal)
        .then((next) => {
          if (!mounted.current || signal?.aborted) return;
          if (
            next.business.businessId !== id ||
            next.business.type !== "PHOTOGRAPHER" ||
            next.business.role !== "OWNER"
          )
            throw new ApiError(
              "The profile response did not confirm owner access.",
              403,
            );
          updateBusiness(next.business);
          setContext(next);
        })
        .catch((failure) => {
          if (!mounted.current || signal?.aborted) return;
          if (accessError(failure)) invalidate(failure);
          else setError(errorMessage(failure));
        })
        .finally(() => {
          if (mounted.current && !signal?.aborted) setLoading(false);
        });
    },
    [id, updateBusiness, invalidate],
  );
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    void load(controller.signal);
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [load]);
  if (loading) return <BusinessLoading label="Loading business details…" />;
  if (error || !context)
    return (
      <BusinessNotice title="Business details could not be loaded">
        <p role="alert">{error || "Please try again."}</p>
        <Button
          color="secondary"
          className="business-button business-secondary"
          onPress={() => {
            setLoading(true);
            setError("");
            void load();
          }}
        >
          Try again
        </Button>
      </BusinessNotice>
    );
  if (mode !== "overview") return <PhotographerProfileForm initial={context} />;
  return (
    <div className="business-content space-y-8">
      <header className="rounded-3xl border border-border-button-default bg-background-primary-default p-6 sm:p-8">
        <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Photographer workspace</p>
        <h1 className="mt-3 text-title-1-medium text-text-primary">Your client galleries</h1>
        <p className="mt-3 max-w-2xl text-body-regular text-text-secondary">
          Create a gallery for {context.profile.displayName}, upload the photos, and collect your client’s favourites for their album.
        </p>
        <Link
          className="mt-6 inline-flex rounded-xl bg-button-primary px-5 py-3 text-body-medium text-foreground-full outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
          href={businessHref("/business/galleries", id)}
        >
          Create or manage galleries
        </Link>
      </header>
      <GalleryDashboard businessId={id} />
      <section aria-labelledby="workflow-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Your workflow</p>
            <h2 id="workflow-heading" className="mt-2 text-title-2-medium text-text-primary">Make a book together</h2>
          </div>
          <p className="max-w-lg text-body-2-regular text-text-secondary">Each step keeps the photos private and tied to your business.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { number: "01", title: "Share a gallery", description: "Upload event photos, wait for the previews, then send your client a private link.", href: "/business/galleries", action: "Manage galleries" },
            { number: "02", title: "Get their picks", description: "Your client can save a draft before confirming the photos for their book.", href: "/business/galleries", action: "Review selections" },
            { number: "03", title: "Design the album", description: "Start from a confirmed selection and keep every original linked to the project.", href: "/business/albums", action: "Open business albums" },
          ].map((step) => (
            <article key={step.number} className="flex flex-col rounded-3xl border border-border-button-default bg-background-primary-default p-5 sm:p-6">
              <span className="text-title-3-semibold text-accent-600">{step.number}</span>
              <h3 className="mt-5 text-headline-medium text-text-primary">{step.title}</h3>
              <p className="mt-2 flex-1 text-body-2-regular text-text-secondary">{step.description}</p>
              <Link
                className="mt-6 inline-flex text-body-2-medium text-accent-600 underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                href={businessHref(step.href, id)}
              >
                {step.action} →
              </Link>
            </article>
          ))}
        </div>
      </section>
      <section className="rounded-3xl border border-border-button-default bg-background-secondary-default p-5 sm:p-6" aria-labelledby="profile-summary">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Business details</p>
            <h2 id="profile-summary" className="mt-2 text-title-3-semibold text-text-primary">Profile and billing</h2>
          </div>
          <Link className="text-body-2-medium text-accent-600 underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring" href={businessHref("/business/settings/profile", id)}>
            Edit details
          </Link>
        </div>
        <div className="mt-5"><ProfileDetails profile={context.profile} /></div>
      </section>
      <p className="text-caption-1-regular text-text-tertiary">
        Personal projects are in <Link className="underline" href="/">My albums</Link>.
      </p>
    </div>
  );
}

function GalleryDashboard({ businessId }: { businessId: string }) {
  const [galleries, setGalleries] = useState<GallerySummary[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void createGalleryApi(businessId).list({ page: 1, limit: 4, status: "", search: "" }, controller.signal).then((result) => {
      if (!controller.signal.aborted) setGalleries(result.galleries.filter((gallery) => gallery.businessId === businessId));
    }).catch(() => { if (!controller.signal.aborted) setGalleries([]); });
    return () => controller.abort();
  }, [businessId]);
  return <section aria-labelledby="recent-galleries" className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-caption-1-semibold uppercase tracking-widest text-text-tertiary">Start here</p><h2 id="recent-galleries" className="mt-2 text-title-2-medium text-text-primary">Recent galleries</h2></div><Link className="text-body-2-medium text-accent-600 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring" href={businessHref("/business/galleries", businessId)}>View all galleries →</Link></div>
    {galleries === null ? <p role="status" className="text-body-2-regular text-text-secondary">Loading galleries…</p> : galleries.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{galleries.map((gallery) => <li key={gallery.id}><Link className="block overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default outline-none hover:border-accent-600 focus-visible:ring-2 focus-visible:ring-border-focus-ring" href={businessHref(`/business/galleries/${gallery.id}`, businessId)}><div className="relative aspect-square bg-background-secondary-default">{gallery.coverThumbnailUrl ? <Image src={gallery.coverThumbnailUrl} alt="" fill unoptimized referrerPolicy="no-referrer" className="object-cover" sizes="(max-width: 640px) 50vw, 25vw" /> : <span className="grid h-full place-items-center text-caption-1-medium text-text-tertiary">{gallery.photoCount ? "Preparing previews" : "Add photos"}</span>}</div><div className="p-3"><h3 className="truncate text-body-2-semibold text-text-primary">{gallery.title}</h3><p className="mt-1 truncate text-caption-1-regular text-text-secondary">{gallery.clientName} · {gallery.status.toLowerCase()}</p></div></Link></li>)}</ul> : <p className="rounded-2xl border border-dashed border-border-button-default p-5 text-body-2-regular text-text-secondary">No galleries yet. Create a draft to start uploading photos.</p>}
  </section>;
}
