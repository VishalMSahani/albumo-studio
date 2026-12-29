"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError } from "@/lib/api-client";
import { storefrontUrl } from "@/lib/config";
import { Button } from "@/components/base/buttons/button";

type Session =
  | { state: "loading" | "guest" | "unavailable" }
  | { state: "ready"; user: { id: string; name: string | null } };
const SessionContext = createContext<{
  session: Session;
  reload: () => void;
} | null>(null);
export function SessionProvider({
  children,
  serverRendering = false,
}: {
  children: ReactNode;
  serverRendering?: boolean;
}) {
  const [session, setSession] = useState<Session>({ state: "loading" });
  const request = useRef(0);
  const mounted = useRef(false);
  const identity = useRef<string | null>(null);
  const renderGrantUntil = useRef(0);
  const renderGrantWrite = useRef(Promise.resolve());
  const syncRenderGrant = useCallback(
    (userId: string | null) => {
      if (!serverRendering || process.env.NODE_ENV !== "production") return;
      renderGrantWrite.current = renderGrantWrite.current
        .catch(() => {})
        .then(async () => {
          if (
            identity.current !== userId ||
            (userId && renderGrantUntil.current > Date.now())
          )
            return;
          const token = userId
            ? await api.post<{ grant: string }>(
                "/api/studio/projects/render-session",
              )
            : null;
          if (identity.current !== userId) return;
          const response = await fetch("/api/studio-render-session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ grant: token?.grant ?? null }),
            signal: AbortSignal.timeout(7000),
          });
          if (response.ok && identity.current === userId && userId)
            renderGrantUntil.current = Date.now() + 7 * 60_000;
        })
        .catch(() => {
          // A new or expired grant falls back to the regular browser session.
        });
    },
    [serverRendering],
  );
  const reload = useCallback(async () => {
    const version = ++request.current;
    let next: Session;
    try {
      const user = await api.get<{ id: string; name: string | null }>(
        "/api/auth/me",
      );
      next = { state: "ready", user };
    } catch (error) {
      next = {
        state:
          error instanceof ApiError && error.status === 401
            ? "guest"
            : "unavailable",
      };
    }
    if (!mounted.current || version !== request.current) return;
    if (next.state === "unavailable" && identity.current) return;
    const nextIdentity = next.state === "ready" ? next.user.id : null;
    if (identity.current !== nextIdentity) {
      renderGrantUntil.current = 0;
      api.identityChanged();
    }
    identity.current = nextIdentity;
    setSession(next);
    if (next.state !== "unavailable") syncRenderGrant(nextIdentity);
  }, [syncRenderGrant]);
  useEffect(() => {
    mounted.current = true;
    void reload();
    const focus = () => {
      if (!document.hidden) void reload();
    };
    const expired = () => {
      request.current++;
      identity.current = null;
      renderGrantUntil.current = 0;
      api.identityChanged();
      setSession({ state: "guest" });
      syncRenderGrant(null);
    };
    window.addEventListener("focus", focus);
    window.addEventListener("albumo-session-expired", expired);
    return () => {
      mounted.current = false;
      window.removeEventListener("focus", focus);
      window.removeEventListener("albumo-session-expired", expired);
    };
  }, [reload, syncRenderGrant]);
  return (
    <SessionContext.Provider value={{ session, reload }}>
      {children}
    </SessionContext.Provider>
  );
}
export function useStudioSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("SessionProvider is required");
  return context;
}
export function useStudioAccountId() {
  const session = useContext(SessionContext)?.session;
  return session?.state === "ready" ? session.user.id : undefined;
}
export function SessionGate({
  children,
  initialUser,
}: {
  children: ReactNode;
  initialUser?: { id: string };
}) {
  const { session, reload } = useStudioSession();
  if (session.state === "ready")
    return <div key={session.user.id}>{children}</div>;
  if (session.state === "loading" && initialUser)
    return <div key={initialUser.id}>{children}</div>;
  return (
    <div className="project-message" role="status">
      <h2>
        {session.state === "loading"
          ? "Opening your space…"
          : session.state === "guest"
            ? "Your stories deserve a home."
            : "We couldn’t reach your account."}
      </h2>
      <p>
        {session.state === "guest"
          ? "Sign in to Albumo, then return here to create and find your saved albums."
          : session.state === "unavailable"
            ? "Your albums haven’t been changed. Try connecting again."
            : "Checking your Albumo account."}
      </p>
      {session.state === "guest" && (
        <a
          className="text-link"
          href={storefrontUrl("/login")}
          target="_blank"
          rel="noopener noreferrer"
        >
          Sign in to Albumo (opens a new tab) ↗
        </a>
      )}
      {session.state !== "loading" && (
        <Button color="secondary" onPress={reload}>
          Try again
        </Button>
      )}
    </div>
  );
}
