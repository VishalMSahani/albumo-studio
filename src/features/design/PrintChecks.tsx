"use client";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api-client";
import { accessError } from "@/features/business/api";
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
export function PrintChecks({
  id,
  businessId,
  onAccessDenied,
  revision,
  dirty,
  onReport,
  onSelect,
}: {
  id: string;
  businessId?: string;
  onAccessDenied?: (error: unknown) => void;
  revision: number;
  dirty: boolean;
  onReport: (report: PrintReport | null) => void;
  onSelect: (page: number, slot: number) => void;
}) {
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
    if (dirty) return () => c.abort();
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
  }, [root, businessId, revision, dirty, reload, onReport, onAccessDenied]);
  async function accept() {
    if (businessId || !report || busy || !confirmed) return;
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
  if (dirty)
    return (
      <p className="project-feedback">
        Save your changes to refresh the print checks.
      </p>
    );
  return (
    <section className="print-checks" aria-label="Print checks">
      <div>
        <h2>One last look</h2>
        <p>
          {report?.accepted
            ? "This saved version is approved by you."
            : "Check your photos, cropping and text before continuing."}
        </p>
      </div>
      {error && (
        <p role="alert">
          {error}{" "}
          <Button color="tertiary" onPress={() => setReload((n) => n + 1)}>
            Refresh checks
          </Button>
        </p>
      )}
      {!report && !error && <p role="status">Checking your saved album...</p>}
      {report && (
        <>
          <p className="text-sm text-muted">
            {report.profile
              ? `${report.profile.targetDpi} DPI target / ${report.profile.minimumDpi} DPI minimum. ${report.profile.bleedMm} mm bleed, ${report.profile.safeMm} mm safe margin.`
              : businessId
                ? "Print specifications are pending. Review the digital preview; production and client approval are not recorded here."
                : "Print specifications are pending. This confirms your digital design; Albumo still needs to approve it for production."}
          </p>
          {report.issues.map((issue) => (
            <p key={issue} role="alert">
              {issue}
            </p>
          ))}
          <details className="album-options">
            <summary>
              Photo checks: {report.lowCount} low resolution,{" "}
              {report.warningCount} to review, {report.repeatedCount} repeated
              photos
            </summary>
            <ul className="print-check-list">
              {report.slots.map((p) => (
                <li key={`${p.page}-${p.slot}`}>
                  <span>
                    {p.label}
                    <small>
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
          {businessId && (
            <p className="business-field-hint">
              These checks help you review the saved design. They do not record
              client approval or authorize a business order.
            </p>
          )}
          {!businessId && !report.accepted && (
            <>
              <label className="proof-confirm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  disabled={!report.canApprove || busy}
                />
                I checked every page, photo crop and text, including any
                repeated photos or quality warnings.
              </label>
              <Button
                isDisabled={!confirmed || !report.canApprove}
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
