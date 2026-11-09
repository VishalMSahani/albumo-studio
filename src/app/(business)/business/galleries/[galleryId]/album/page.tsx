import { notFound } from "next/navigation";
import { CreateSelectionAlbum } from "@/features/business-albums/CreateSelectionAlbum";
import { albumIdPattern } from "@/features/business-albums/api";
export const metadata = { title: "Create client album | Albumo Studio" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ galleryId: string }>;
  searchParams: Promise<{ shareId?: string }>;
}) {
  const { galleryId } = await params;
  const { shareId } = await searchParams;
  if (
    !albumIdPattern.test(galleryId) ||
    !shareId ||
    !albumIdPattern.test(shareId)
  )
    notFound();
  return <CreateSelectionAlbum galleryId={galleryId} shareId={shareId} />;
}
