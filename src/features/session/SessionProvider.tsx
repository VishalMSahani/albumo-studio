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
import { usePathname } from "next/navigation";
export function SessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const guestUpload =
    pathname.startsWith("/collect/") || pathname.startsWith("/g/");
  const [session, setSession] = useState<Session>({ state: "loading" });
  const request = useRef(0);
  const mounted = useRef(false);
  const identity = useRef<string | null>(null);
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
    const nextIdentity = next.state === "ready" ? next.user.id : null;
    if (identity.current !== nextIdentity) api.identityChanged();
    identity.current = nextIdentity;
    setSession(next);
  }, []);
  useEffect(() => {
    if (guestUpload) {
      mounted.current = false;
      request.current++;
      identity.current = null;
      api.identityChanged();
      let alive = true;
      queueMicrotask(() => {
        if (alive) setSession({ state: "guest" });
      });
      return () => {
        alive = false;
      };
    }
    mounted.current = true;
    void reload();
    const focus = () => {
      if (!document.hidden) void reload();
    };
    const expired = () => {
      request.current++;
      identity.current = null;
      api.identityChanged();
      setSession({ state: "guest" });
    };
    window.addEventListener("focus", focus);
    window.addEventListener("albumo-session-expired", expired);
    return () => {
      mounted.current = false;
      window.removeEventListener("focus", focus);
      window.removeEventListener("albumo-session-expired", expired);
    };
  }, [reload, guestUpload]);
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
export function SessionGate({ children }: { children: ReactNode }) {
  const { session, reload } = useStudioSession();
  if (session.state === "ready")
    return <div key={session.user.id}>{children}</div>;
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
