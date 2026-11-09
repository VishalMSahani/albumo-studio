import { notFound } from "next/navigation";
import { BusinessAlbumDesigner } from "@/features/business-albums/BusinessAlbumDesigner";
import { albumIdPattern } from "@/features/business-albums/api";
export const metadata = { title: "Design client album | Albumo Studio" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const { id } = await params;
  if (!albumIdPattern.test(id)) notFound();
  return (
    <BusinessAlbumDesigner
      id={id}
      initialPreview={(await searchParams).preview === "1"}
    />
  );
}
