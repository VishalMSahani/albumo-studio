"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  BusinessContext,
  BusinessSummary,
} from "../../../../packages/business-contracts/index";
import { Button } from "@/components/base/buttons/button";
import { useStudioSession } from "@/features/session/SessionProvider";
import { ApiError, errorMessage } from "@/lib/api-client";
import { storefrontUrl } from "@/lib/config";
import { businessApi, businessHref } from "./api";

const Context = createContext<{
  business: BusinessSummary;
  updateBusiness: (business: BusinessSummary, mutation?: boolean) => void;
  invalidate: (error: unknown) => void;
} | null>(null);

export function BusinessNotice({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="business-notice">
      <h1>{title}</h1>
      {children}
    </section>
  );
}

export function BusinessLoading({
  label = "Loading your business…",
}: {
  label?: string;
}) {
  return (
    <BusinessNotice title={label}>
      <p role="status">Checking the latest account details.</p>
    </BusinessNotice>
  );
}

export function BusinessProvider({ children }: { children: ReactNode }) {
  const { session, reload } = useStudioSession();
  return (
    <div className="business-shell">
      <a className="skip-link" href="#business-main">
        Skip to content
      </a>
      <header className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 border-b border-border-button-default px-4 py-3 sm:px-8">
        <Link href="/business" className="inline-flex min-h-11 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" aria-label="Albumo Partner workspace">
          <Image src="/albumo_partner_logo.png" alt="Albumo Partner" width={210} height={42} priority className="h-auto w-40 sm:w-48" />
        </Link>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-caption-1-medium text-text-secondary sm:text-body-2-medium">
          {session.state === "ready" && (
            <span className="max-w-40 truncate" title={session.user.name || "Albumo account"}>{session.user.name || "Albumo account"}</span>
          )}
          <a href={storefrontUrl("/account")}>Account</a>
          <Link href="/">My albums</Link>
        </div>
      </header>
      {session.state === "ready" ? (
        <AuthorizedBusiness key={session.user.id}>
          {children}
        </AuthorizedBusiness>
      ) : (
        <main id="business-main" className="business-main" tabIndex={-1}>
          {session.state === "loading" ? (
            <BusinessLoading label="Checking your account…" />
          ) : (
            <BusinessNotice
              title={
                session.state === "guest"
                  ? "Sign in to your business"
                  : "We couldn’t reach your account"
              }
            >
              <p>
                {session.state === "guest"
                  ? "Use your Albumo account to continue. Your application status will guide you back to Studio."
                  : "Business details are hidden until your account can be confirmed."}
              </p>
              <div className="business-actions">
                {session.state === "guest" && (
                  <a
                    className="business-link-button"
                    href={storefrontUrl(
                      "/login?redirect=/business/application",
                    )}
                  >
                    Sign in to Albumo
                  </a>
                )}
                <Button
                  color="secondary"
                  className="business-button business-secondary"
                  onPress={reload}
                >
                  Check account again
                </Button>
              </div>
            </BusinessNotice>
          )}
        </main>
      )}
      <footer className="business-footer">
        <a href={storefrontUrl("/help")}>Help</a>
        <a href={storefrontUrl("/business/application")}>Application status</a>
      </footer>
    </div>
  );
}

function AuthorizedBusiness({ children }: { children: ReactNode }) {
  const [data, setData] = useState<BusinessContext | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const generation = useRef(0);
  const mounted = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const query = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { reload: reloadSession } = useStudioSession();
  const requestedId = query.get("businessId");

  const load = useCallback(() => {
    const current = ++generation.current;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    return businessApi
      .me(abort.signal)
      .then((next) => {
        if (!mounted.current || current !== generation.current) return;
        setData((previous) => ({
          ...next,
          businesses: next.businesses.map((row) => {
            const known = previous?.businesses.find(
              (item) => item.businessId === row.businessId,
            );
            return known && known.version > row.version ? known : row;
          }),
        }));
        setError(null);
      })
      .catch((failure) => {
        if (
          !mounted.current ||
          current !== generation.current ||
          abort.signal.aborted
        )
          return;
        setData(null);
        setError(failure);
      })
      .finally(() => {
        if (mounted.current && current === generation.current) {
          setLoading(false);
          setChecking(false);
        }
      });
  }, []);
  useEffect(() => {
    mounted.current = true;
    void load();
    const focus = () => {
      if (!document.hidden) {
        setChecking(true);
        void load();
      }
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      mounted.current = false;
      controller.current?.abort();
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [load]);

  const updateBusiness = useCallback(
    (next: BusinessSummary, mutation = false) => {
      // Mutations invalidate an in-flight older /me snapshot. Ordinary profile
      // reads must not cancel account/membership revalidation. Versions prevent
      // a slower profile/context read from rolling a business status backwards.
      if (mutation) {
        generation.current++;
        controller.current?.abort();
        setChecking(false);
      }
      setData(
        (previous) =>
          previous && {
            ...previous,
            businesses: previous.businesses.map((row) =>
              row.businessId === next.businessId && next.version >= row.version
                ? next
                : row,
            ),
          },
      );
    },
    [],
  );
  const invalidate = useCallback(
    (failure: unknown) => {
      generation.current++;
      controller.current?.abort();
      setChecking(false);
      setData(null);
      setError(failure);
      if (failure instanceof ApiError && failure.status === 401)
        reloadSession();
    },
    [reloadSession],
  );

  const business =
    data?.businesses.find((row) => row.businessId === requestedId) ??
    (!requestedId && data?.businesses.length === 1 ? data.businesses[0] : null);
  const choose = (id: string) =>
    router.replace(
      businessHref(
        pathname.startsWith("/business/galleries/")
          ? "/business/galleries"
          : pathname.startsWith("/business/albums/")
            ? "/business/albums"
            : pathname,
        id,
      ),
    );
  return (
    <main id="business-main" className="business-main" tabIndex={-1}>
      {loading ? (
        <BusinessLoading />
      ) : error ? (
        <BusinessNotice
          title={
            error instanceof ApiError && error.status === 401
              ? "Your session needs attention"
              : "Business access could not be confirmed"
          }
        >
          <p role="alert">{errorMessage(error)}</p>
          <p>
            Private business details are hidden. Check your account or try
            loading again.
          </p>
          <div className="business-actions">
            {error instanceof ApiError && error.status === 401 && (
              <a
                className="business-link-button"
                href={storefrontUrl("/login?redirect=/business/application")}
              >
                Sign in to Albumo
              </a>
            )}
            <Button
              color="secondary"
              className="business-button business-secondary"
              isLoading={checking}
              onPress={() => {
                setChecking(true);
                reloadSession();
                void load();
              }}
            >
              Try again
            </Button>
          </div>
        </BusinessNotice>
      ) : !data?.businesses.length ? (
        <NoBusiness application={data?.application ?? null} />
      ) : !business ? (
        <BusinessNotice
          title={
            requestedId
              ? "This business is not available to your account"
              : "Choose your business"
          }
        >
          <p>
            {requestedId
              ? "Choose one of your authorized businesses below. A link does not grant business access."
              : "Each business has its own contact and billing details."}
          </p>
          <ul className="business-selection">
            {data.businesses.map((row) => (
              <li key={row.businessId}>
                <Button
                  color="secondary"
                  className="business-button business-choice"
                  onPress={() => choose(row.businessId)}
                >
                  <span>{row.displayName}</span>
                  <span>{statusLabel(row.status)}</span>
                </Button>
              </li>
            ))}
          </ul>
        </BusinessNotice>
      ) : business.type !== "PHOTOGRAPHER" || business.role !== "OWNER" ? (
        <BusinessNotice title="Owner access is required">
          <p>
            This workspace currently supports photographer business owners only.
            Contact the business owner for help.
          </p>
        </BusinessNotice>
      ) : (
        <Context.Provider value={{ business, updateBusiness, invalidate }}>
          <div className="business-toolbar !mb-3">
            <div>
              <strong>{business.displayName}</strong>
              <span className="business-status">
                {statusLabel(business.status)}
              </span>
            </div>
            {data.businesses.length > 1 && (
              <label className="business-switch">
                Business
                <select
                  aria-label="Switch business"
                  value={business.businessId}
                  onChange={(event) => choose(event.target.value)}
                >
                  {data.businesses.map((row) => (
                    <option key={row.businessId} value={row.businessId}>
                      {row.displayName}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {business.status !== "SUSPENDED" && (
            <nav className="mb-6 flex max-w-full gap-1 overflow-x-auto border-b border-border-button-default pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Business navigation">
              {business.status === "ACTIVE" && (
                <Link className="shrink-0 rounded-xl px-3 py-2.5 text-body-2-medium text-text-secondary outline-none transition-colors hover:bg-background-secondary-default aria-[current=page]:bg-background-secondary-default aria-[current=page]:text-accent-600 focus-visible:ring-2 focus-visible:ring-border-focus-ring motion-reduce:transition-none" href={businessHref("/business/galleries", business.businessId)} aria-current={pathname.startsWith("/business/galleries") ? "page" : undefined}>Galleries</Link>
              )}
              <Link
                className="shrink-0 rounded-xl px-3 py-2.5 text-body-2-medium text-text-secondary outline-none transition-colors hover:bg-background-secondary-default aria-[current=page]:bg-background-secondary-default aria-[current=page]:text-accent-600 focus-visible:ring-2 focus-visible:ring-border-focus-ring motion-reduce:transition-none"
                href={businessHref("/business", business.businessId)}
                aria-current={pathname === "/business" ? "page" : undefined}
              >
                Overview
              </Link>
              <Link
                className="shrink-0 rounded-xl px-3 py-2.5 text-body-2-medium text-text-secondary outline-none transition-colors hover:bg-background-secondary-default aria-[current=page]:bg-background-secondary-default aria-[current=page]:text-accent-600 focus-visible:ring-2 focus-visible:ring-border-focus-ring motion-reduce:transition-none"
                href={businessHref(
                  business.status === "PENDING_SETUP"
                    ? "/business/onboarding"
                    : "/business/settings/profile",
                  business.businessId,
                )}
                aria-current={
                  pathname === "/business/onboarding" ||
                  pathname.startsWith("/business/settings")
                    ? "page"
                    : undefined
                }
              >
                {business.status === "PENDING_SETUP"
                  ? "Complete setup"
                  : "Profile & billing"}
              </Link>
              {business.status === "ACTIVE" && (
                <Link
                  className="shrink-0 rounded-xl px-3 py-2.5 text-body-2-medium text-text-secondary outline-none transition-colors hover:bg-background-secondary-default aria-[current=page]:bg-background-secondary-default aria-[current=page]:text-accent-600 focus-visible:ring-2 focus-visible:ring-border-focus-ring motion-reduce:transition-none"
                  href={businessHref("/business/albums", business.businessId)}
                  aria-current={
                    pathname.startsWith("/business/albums") ? "page" : undefined
                  }
                >
                  Albums
                </Link>
              )}
            </nav>
          )}
          <div key={`${business.businessId}:${business.status}`}>
            {business.status === "SUSPENDED" ? (
              <BusinessNotice title="Business access is suspended">
                <p>
                  Contact Albumo support to discuss your business status. Setup,
                  profile changes and activation are unavailable while
                  suspended.
                </p>
                <p>Your customer account and personal albums are separate.</p>
                <a
                  className="business-link-button"
                  href={storefrontUrl("/help")}
                >
                  Contact support
                </a>
              </BusinessNotice>
            ) : (
              children
            )}
          </div>
        </Context.Provider>
      )}
    </main>
  );
}

function NoBusiness({
  application,
}: {
  application: BusinessContext["application"];
}) {
  const statuses = {
    DRAFT: [
      "Continue your photographer application",
      "Your draft has not been submitted. Finish the application on Albumo.",
      "Continue application",
    ],
    SUBMITTED: [
      "Your application is under review",
      "We’ll update your application status after review. Business setup opens after approval.",
      "View application status",
    ],
    CHANGES_REQUESTED: [
      "Your application needs changes",
      "Review the feedback and update your application on Albumo.",
      "Update application",
    ],
    DECLINED: [
      "Your application was declined",
      "Your application is read-only unless the review team reopens it. View the decision and support options on Albumo.",
      "View application status",
    ],
    APPROVED: [
      "Your business access is not available yet",
      "Your application is approved, but no business membership was returned. Check the status page or contact support.",
      "View application status",
    ],
  } as const;
  const [title, description, action] = application
    ? statuses[application.status]
    : [
        "Start your photographer business",
        "Apply on Albumo first. An approved application gives you access to business setup in Studio.",
        "Apply as a photographer",
      ];
  return (
    <BusinessNotice title={title}>
      <p>{description}</p>
      {application?.reviewNote && (
        <p className="business-review-note">
          Review feedback: {application.reviewNote}
        </p>
      )}
      <a
        className="business-link-button"
        href={storefrontUrl(
          application
            ? "/business/application"
            : "/business/photographers/apply",
        )}
      >
        {action}
      </a>
    </BusinessNotice>
  );
}

export function statusLabel(status: BusinessSummary["status"]) {
  return {
    PENDING_SETUP: "Pending setup",
    ACTIVE: "Active",
    SUSPENDED: "Suspended",
  }[status];
}

export function useBusiness() {
  const context = useContext(Context);
  if (!context) throw new Error("BusinessProvider is required");
  return context;
}
