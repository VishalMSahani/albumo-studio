import type { Metadata } from "next";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import "./globals.css";
import "./collection.css";
import "./minimal.css";
import "./studio-ui.css";

export const metadata: Metadata = {
  title: {
    default: "Albumo Studio — Your memories, taking shape",
    template: "%s | Albumo Studio",
  },
  description: "A creative home for your photo books and favourite memories.",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-US" dir="ltr">
      <body>
        <DirectionProvider locale="en-US">{children}</DirectionProvider>
      </body>
    </html>
  );
}
