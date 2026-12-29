"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SessionBadge } from "@/features/session/SessionBadge";
import { storefrontUrl } from "@/lib/config";

export function StudioShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (/^\/projects\/[^/]+\/(edit|preview)$/.test(pathname))
    return (
      <div className="studio-shell">
        <div className="studio-body">
          <main id="main">{children}</main>
        </div>
      </div>
    );
  if (pathname === "/start" || /^\/projects\/[^/]+\/photos$/.test(pathname))
    return (
      <main
        id="main"
        className="relative flex min-h-dvh items-center justify-center bg-background-secondary-default px-4 py-24 text-text-primary"
      >
        {children}
      </main>
    );
  return (
    <div className="studio-shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="studio-body">
        <header className="studio-header">
          <a
            href={storefrontUrl("/")}
            className="studio-brand"
            aria-label="Albumo home"
          >
            <Image
              src="/albumo-logo.png"
              alt="Albumo"
              width={136}
              height={64}
              priority
            />
          </a>
          <nav aria-label="Studio navigation" className="studio-header-links">
            <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
              My albums
            </Link>
            <a href={storefrontUrl("/cart")}>Cart</a>
          </nav>
          <SessionBadge />
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="studio-footer">
          <a href={storefrontUrl("/help")}>Help</a>
        </footer>
      </div>
    </div>
  );
}
