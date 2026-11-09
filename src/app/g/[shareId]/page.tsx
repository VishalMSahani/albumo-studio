import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ClientGalleryPage from "@/features/client-gallery/ClientGalleryPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private photo selection",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function ClientGalleryRoute({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const { shareId } = await params;
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      shareId,
    )
  )
    notFound();
  return <ClientGalleryPage shareId={shareId} />;
}
