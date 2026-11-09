"use client";
import { storefrontUrl } from "@/lib/config";
import { useStudioSession } from "./SessionProvider";
export function SessionBadge() {
  const { session } = useStudioSession();
  if (session.state === "loading")
    return (
      <span className="session-pill text-muted" role="status">
        Connecting…
      </span>
    );
  if (session.state === "unavailable")
    return (
      <a className="session-pill" href={storefrontUrl("/account")}>
        Account unavailable ↗
      </a>
    );
  const name =
    session.state === "ready" ? session.user.name || "Your account" : "Sign in";
  return (
    <a
      className="session-pill"
      href={storefrontUrl(session.state === "ready" ? "/account" : "/login")}
      aria-label={name}
      title={name}
    >
      <span aria-hidden="true" className="avatar">
        {session.state === "ready" ? name.charAt(0).toUpperCase() : "♡"}
      </span>
      <span className="max-w-32 truncate">{name}</span>
    </a>
  );
}
