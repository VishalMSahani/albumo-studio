import type { Metadata } from "next";
import { GalleryDetail } from "@/features/galleries/GalleryDetail";
export const metadata: Metadata = { title: "Client gallery | Albumo Studio" };
export default async function GalleryPage({
  params,
}: {
  params: Promise<{ galleryId: string }>;
}) {
  const { galleryId } = await params;
  return <GalleryDetail galleryId={galleryId} />;
}
