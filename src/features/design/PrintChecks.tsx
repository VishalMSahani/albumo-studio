"use client";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api-client";
import { accessError } from "@/features/business/api";
import { cx } from "@/utils/cx";
import { Counter } from "@/components/base/badges/counter";
import { Button } from "@/components/base/buttons/button";
export type PrintReport = {
  revision: number;
  accepted: boolean;
  specificationsPending: boolean;
  canApprove: boolean;
  reportHash: string;
  widthMm: number;
  heightMm: number;
  bleedWidthMm: number;
  bleedHeightMm: number;
  profile: null | {
    supplier: string;
    targetDpi: number;
    minimumDpi: number;
    bleedMm: number;
    safeMm: number;
  };
  issues: string[];
  lowCount: number;
  warningCount: number;
  repeatedCount: number;
  slots: {
    page: number;
    slot: number;
    label: string;
    dpi: number | null;
    status: string;
    repeated: boolean;
  }[];
};
type ReviewOptions = {
  id: string;
  businessId?: string;
  onAccessDenied?: (error: unknown) => void;
  revision: number;
  dirty: boolean;
  onReport: (report: PrintReport | null) => void;
  enabled?: boolean;
};
export function useDesignReview({
  id,
  businessId,
  onAccessDenied,
  revision,
  dirty,
  onReport,
  enabled = true,
}: ReviewOptions) {
  const [report, setReport] = useState<PrintReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [reload, setReload] = useState(0);
  const root = businessId
    ? `/api/v1/business/${encodeURIComponent(businessId)}/albums/${encodeURIComponent(id)}`
    : `/api/studio/projects/${id}`;
  useEffect(() => {
    const c = new AbortController();
    onReport(null);
    if (!enabled || dirty) return () => c.abort();
    api
      .get<PrintReport>(`${root}/quality`, {
        signal: c.signal,
      })
      .then((value) => {
        if (!c.signal.aborted) {
          setReport(value);
          onReport(value);
          setConfirmed(false);
          setError("");
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          if (businessId && accessError(e)) onAccessDenied?.(e);
          setError(errorMessage(e));
        }
      });
    return () => c.abort();
  }, [
    root,
    businessId,
    revision,
    dirty,
    reload,
    onReport,
    onAccessDenied,
    enabled,
  ]);
  async function accept() {
    if (
      businessId ||
      !report ||
      !enabled ||
      !!error ||
      report.revision !== revision ||
      dirty ||
      busy ||
      !confirmed ||
      !report.canApprove
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/studio/projects/${id}/proof`, {
        baseRevision: revision,
        reportHash: report.reportHash,
        accepted: true,
      });
      const next = { ...report, accepted: true };
      setReport(next);
      onReport(next);
    } catch (e) {
      setError(errorMessage(e));
      onReport(null);
    } finally {
      setBusy(false);
    }
  }
  return {
    report: enabled && !dirty && report?.revision === revision ? report : null,
    error,
    busy,
    confirmed,
    setConfirmed,
    accept,
    retry: () => {
      setReport(null);
      setConfirmed(false);
      setError("");
      setReload((n) => n + 1);
    },
    saving: dirty,
  };
}
export type DesignReview = ReturnType<typeof useDesignReview>;
export function DesignApproval({ review }: { review: DesignReview }) {
  const {
    report,
    error,
    busy,
    confirmed,
    setConfirmed,
    accept,
    retry,
    saving,
  } = review;
  return (
    <section className="grid gap-4" aria-label="Design approval">
      {saving && (
        <p role="status" className="text-body-regular text-text-secondary">
          Saving your latest changes...
        </p>
      )}
      {!saving && !report && !error && (
        <p role="status" className="text-body-regular text-text-secondary">
          Loading your design...
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="grid gap-2 text-body-regular text-text-error-primary"
        >
          {error}
          <Button color="tertiary" onPress={retry}>
            Try again
          </Button>
        </div>
      )}
      {report?.accepted ? (
        <p role="status" className="text-body-regular text-text-secondary">
          This saved version is approved by you.
        </p>
      ) : (
        report && (
          <>
            {!report.canApprove && (
              <p
                role="alert"
                className="text-body-regular text-text-error-primary"
              >
                Return to preview to finish reviewing your album.
              </p>
            )}
            <label className="proof-confirm flex! items-start! gap-3! text-body-regular! text-text-primary">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                disabled={!report.canApprove || busy || !!error}
              />
              I have reviewed and approve this design.
            </label>
            <Button
              isDisabled={!confirmed || !report.canApprove || !!error}
              isLoading={busy}
              onPress={accept}
            >
              Approve this design
            </Button>
          </>
        )
      )}
    </section>
  );
}
export function PrintChecks({
  id,
  businessId,
  onAccessDenied,
  revision,
  dirty,
  onReport,
  onSelect,
  compact = false,
}: {
  compact?: boolean;
  id: string;
  businessId?: string;
  onAccessDenied?: (error: unknown) => void;
  revision: number;
  dirty: boolean;
  onReport: (report: PrintReport | null) => void;
  onSelect: (page: number, slot: number) => void;
}) {
  const {
    report: current,
    error,
    busy,
    confirmed,
    setConfirmed,
    retry,
    accept,
  } = useDesignReview({
    id,
    businessId,
    onAccessDenied,
    revision,
    dirty,
    onReport,
  });
  if (dirty)
    return (
      <p role="status" className="text-body-regular text-text-secondary">
        Saving your latest changes...
      </p>
    );
  return (
    <section
      className={cx(
        "print-checks",
        compact &&
          "m-0! grid! gap-4! rounded-none! border-0! bg-none! bg-transparent! p-0! text-body-regular shadow-none! [&_p]:text-body-regular! [&_h2]:text-title-2-medium!",
      )}
      aria-label="Print checks"
    >
      <div>
        {!compact && <h2>One last look</h2>}
        <p
          role={current?.accepted ? "status" : undefined}
          className="text-text-secondary"
        >
          {current?.accepted
            ? "This saved version is approved by you."
            : "Check each page, photo crop and text."}
        </p>
      </div>
      {error && (
        <div role="alert" className="grid gap-2 text-text-error-primary">
          {error}
          <Button color="tertiary" onPress={retry}>
            Refresh checks
          </Button>
        </div>
      )}
      {!current && !error && <p role="status">Checking your saved album...</p>}
      {current && (
        <>
          {current.issues.map((issue) => (
            <p key={issue} role="alert" className="text-text-error-primary">
              {issue}
            </p>
          ))}
          <div
            className="flex flex-wrap gap-2"
            aria-label="Photo quality summary"
          >
            {current.lowCount > 0 && (
              <Counter className="rounded-full bg-accent-50 px-3 py-1 text-accent-700">
                {current.lowCount} low resolution
              </Counter>
            )}
            {current.warningCount > 0 && (
              <Counter className="rounded-full px-3 py-1">
                {current.warningCount} to review
              </Counter>
            )}
            {current.repeatedCount > 0 && (
              <Counter className="rounded-full px-3 py-1">
                {current.repeatedCount} repeated
              </Counter>
            )}
            {!current.lowCount &&
              !current.warningCount &&
              !current.issues.length && (
                <Counter className="rounded-full px-3 py-1">
                  Photo checks complete
                </Counter>
              )}
          </div>
          <details className="rounded-3xl border border-border-button-default p-4">
            <summary className="cursor-pointer text-body-medium text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring">
              Photo checks &amp; print details
            </summary>
            <p className="mt-3 text-body-2-regular text-text-tertiary">
              {current.profile
                ? `${current.profile.targetDpi} DPI target / ${current.profile.minimumDpi} DPI minimum. ${current.profile.bleedMm} mm bleed, ${current.profile.safeMm} mm safe margin.`
                : businessId
                  ? "Print specifications are pending. Digital review does not record client approval or authorize a business order."
                  : "Digital design approval only. Print specifications and production approval are confirmed separately by Albumo."}
            </p>
            <ul className="mt-3 grid divide-y divide-separator-border">
              {current.slots.map((p) => (
                <li
                  key={`${p.page}-${p.slot}`}
                  className="flex items-center justify-between gap-3 py-3 text-body-2-regular"
                >
                  <span>
                    {p.label}
                    <small className="block text-caption-1-regular text-text-tertiary">
                      {p.dpi === null
                        ? "Dimensions unavailable"
                        : `${p.dpi} effective DPI`}
                      {p.repeated ? " / Used more than once" : ""}
                    </small>
                  </span>
                  <Button
                    color="tertiary"
                    onPress={() => onSelect(p.page, p.slot)}
                  >
                    {p.status === "low" || p.status === "unknown"
                      ? "Check photo"
                      : "View"}
                  </Button>
                </li>
              ))}
            </ul>
          </details>
          {!current.profile && (
            <p className="text-body-2-regular text-text-tertiary">
              Print specifications will be confirmed before production.
            </p>
          )}
          {!businessId && !current.accepted && (
            <>
              <label className="proof-confirm flex! items-start! gap-3! text-body-regular! text-text-primary">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  disabled={!current.canApprove || busy}
                />
                I checked every page, photo crop and text, including any
                repeated photos or quality warnings.
              </label>
              <Button
                isDisabled={!confirmed || !current.canApprove || !!error}
                isLoading={busy}
                onPress={accept}
              >
                Approve this design
              </Button>
            </>
          )}
        </>
      )}
    </section>
  );
}
