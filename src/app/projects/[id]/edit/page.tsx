import { notFound } from "next/navigation";
import { AlbumDesigner } from "@/features/design/AlbumDesigner";
export const metadata = { title: "Design your album" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string; photo?: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  return (
    <div className="page-content">
      <AlbumDesigner
        id={id}
        replacePhoto={(await searchParams).photo}
        initialPreview={(await searchParams).preview === "1"}
      />
    </div>
  );
}
