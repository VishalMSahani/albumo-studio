import { notFound } from "next/navigation";
import { AlbumOnboarding } from "@/features/collection/AlbumOnboarding";
import { PhotoCollection } from "@/features/collection/PhotoCollection";
export const metadata = { title: "Collect your moments" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ auto?: string; view?: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  if ((await searchParams).view !== "library")
    return <AlbumOnboarding key={id} projectId={id} />;
  return (
    <div className="page-content min-w-0 w-full">
      <PhotoCollection id={id} automatic={false} />
    </div>
  );
}
