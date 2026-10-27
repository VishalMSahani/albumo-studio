import type { Metadata } from "next";
import { StudioShell } from "@/components/StudioShell";
import { SessionProvider } from "@/features/session/SessionProvider";
import "./globals.css";
import "./collection.css";
import "./minimal.css";

export const metadata: Metadata = {
  title: {
    default: "Albumo Studio — Your memories, taking shape",
    template: "%s | Albumo Studio",
  },
  description: "A creative home for your photo books and favourite memories.",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>
          <StudioShell>{children}</StudioShell>
        </SessionProvider>
      </body>
    </html>
  );
}
