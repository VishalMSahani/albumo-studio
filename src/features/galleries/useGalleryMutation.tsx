"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { ApiError, errorMessage } from "@/lib/api-client";
import { accessError, uncertainError } from "@/features/business/api";
import { useBusiness } from "@/features/business/BusinessProvider";

type Attempt = {
  label: string;
  execute: (signal: AbortSignal) => Promise<unknown>;
  accept: (value: unknown) => void;
};
export function useGalleryMutation() {
  const { invalidate } = useBusiness();
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState("");
  const controller = useRef<AbortController | null>(null);
  const pending = useRef<Attempt | null>(null);
  const locked = useRef(false);
  const reviewRequired = useRef(false);
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    return () => {
      abort.abort();
      pending.current = null;
    };
  }, []);
  async function perform(attempt: Attempt) {
    const signal = controller.current?.signal;
    if (!signal || signal.aborted || locked.current) return;
    locked.current = true;
    pending.current = attempt;
    setBusy(true);
    setMessage("");
    try {
      const result = await attempt.execute(signal);
      if (signal.aborted) return;
      attempt.accept(result);
      pending.current = null;
      setUncertain(false);
      setMessage(`${attempt.label} confirmed.`);
    } catch (failure) {
      if (signal.aborted) return;
      if (accessError(failure)) {
        pending.current = null;
        invalidate(failure);
      } else if (failure instanceof ApiError && failure.status === 409) {
        pending.current = null;
        setUncertain(false);
        reviewRequired.current = true;
        setConflict(true);
        setMessage(
          "The gallery changed. Review the latest saved version before making another change. Your entered values are retained.",
        );
      } else if (uncertainError(failure)) {
        setUncertain(true);
        setMessage(
          "The result could not be confirmed. It may already be saved. Retry the exact request below; do not start a replacement request.",
        );
      } else {
        pending.current = null;
        setUncertain(false);
        setMessage(errorMessage(failure));
      }
    } finally {
      locked.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }
  return {
    busy,
    uncertain,
    conflict,
    message,
    blocked: busy || uncertain || conflict,
    isBlocked() {
      return (
        locked.current || pending.current !== null || reviewRequired.current
      );
    },
    request<T>(attempt: {
      label: string;
      execute: (signal: AbortSignal) => Promise<T>;
      accept: (value: T) => void;
    }) {
      if (locked.current || pending.current || reviewRequired.current) return;
      void perform({
        ...attempt,
        accept: (value) => attempt.accept(value as T),
      });
    },
    retry() {
      if (pending.current && !locked.current) void perform(pending.current);
    },
    flagConflict() {
      reviewRequired.current = true;
      setConflict(true);
      setMessage(
        "The gallery changed. Review its latest saved version before continuing uploads.",
      );
    },
    resolveConflict() {
      reviewRequired.current = false;
      setConflict(false);
      setMessage(
        "Latest version reviewed. Your entered values are retained; choose the next action explicitly.",
      );
    },
  };
}
export function MutationFeedback({
  mutation,
}: {
  mutation: ReturnType<typeof useGalleryMutation>;
}) {
  return (
    <div className="gallery-feedback" aria-live="polite" aria-atomic="true">
      {mutation.busy && <p role="status">Saving gallery change…</p>}
      {mutation.message && (
        <p role={mutation.uncertain || mutation.conflict ? "alert" : "status"}>
          {mutation.message}
        </p>
      )}
      {mutation.uncertain && (
        <Button
          className="business-button business-secondary"
          color="secondary"
          isLoading={mutation.busy}
          onPress={mutation.retry}
        >
          Retry exact request
        </Button>
      )}
    </div>
  );
}
