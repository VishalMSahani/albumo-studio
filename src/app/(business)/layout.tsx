import type { Metadata } from "next";
import { Suspense } from "react";
import { SessionProvider } from "@/features/session/SessionProvider";
import {
  BusinessLoading,
  BusinessProvider,
} from "@/features/business/BusinessProvider";
import "./business.css";
import "./business-albums.css";

export const metadata: Metadata = {
  title: "Business",
  description: "Your Albumo photographer business workspace.",
};

export default function BusinessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <main className="business-shell business-main">
          <BusinessLoading label="Opening your business…" />
        </main>
      }
    >
      <SessionProvider>
        <BusinessProvider>{children}</BusinessProvider>
      </SessionProvider>
    </Suspense>
  );
}
