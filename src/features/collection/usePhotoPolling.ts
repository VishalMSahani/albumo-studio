"use client";

import { useEffect, useRef } from "react";
import { api } from "@/lib/api-client";

/** One in-flight refresh; fast while working, quiet while idle, paused offscreen/offline. */
export function usePhotoPolling(
  refresh: (signal?: AbortSignal) => Promise<void>,
  {
    enabled = true,
    active = false,
    failed = false,
    statusPath,
  }: {
    enabled?: boolean;
    active?: boolean;
    failed?: boolean;
    statusPath?: string;
  } = {},
) {
  const interval = failed ? 30_000 : active ? 3_000 : 15_000;
  const intervalRef = useRef(interval);
  const failedRef = useRef(failed);
  const reschedule = useRef<(() => void) | null>(null);
  useEffect(() => {
    intervalRef.current = interval;
    failedRef.current = failed;
    reschedule.current?.();
  }, [interval, failed]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let stopped = false;
    let version: string | undefined;
    let refreshedAt = 0;
    const available = () => !document.hidden && navigator.onLine;
    const clear = () => clearTimeout(timer);
    const schedule = () => {
      clear();
      if (!stopped && available())
        timer = setTimeout(() => void poll(), intervalRef.current);
    };
    async function poll() {
      if (stopped || running || !available()) return;
      clear();
      running = true;
      try {
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(20_000),
        ]);
        const status = statusPath
          ? await api
              .get<{ version: string }>(statusPath, { signal })
              .catch(() => null)
          : null;
        if (
          !failedRef.current &&
          status?.version &&
          status.version === version &&
          Date.now() - refreshedAt < 8 * 60_000
        )
          return;
        if (controller.signal.aborted) return;
        await refresh(signal);
        if (!signal.aborted) {
          version = status?.version;
          refreshedAt = Date.now();
        }
      } finally {
        running = false;
        schedule();
      }
    }
    const changed = () => {
      clear();
      if (available()) void poll();
    };
    reschedule.current = () => {
      if (!running) schedule();
    };
    queueMicrotask(() => void poll());
    document.addEventListener("visibilitychange", changed);
    window.addEventListener("focus", changed);
    window.addEventListener("online", changed);
    window.addEventListener("offline", changed);
    return () => {
      stopped = true;
      controller.abort();
      clear();
      reschedule.current = null;
      document.removeEventListener("visibilitychange", changed);
      window.removeEventListener("focus", changed);
      window.removeEventListener("online", changed);
      window.removeEventListener("offline", changed);
    };
  }, [refresh, enabled, statusPath]);
}
