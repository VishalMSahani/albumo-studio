import { notFound, redirect } from "next/navigation";
import { AlbumDesigner } from "@/features/design/AlbumDesigner";
export const metadata = { title: "Design your album" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    preview?: string;
    photo?: string;
    cartRevision?: string;
  }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const query = await searchParams;
  const revision = Number(query.cartRevision);
  const cartRevision =
    /^[1-9]\d*$/.test(String(query.cartRevision)) &&
    Number.isSafeInteger(revision) &&
    revision <= 2147483647
      ? revision
      : undefined;
  if (query.preview === "1") redirect(`/projects/${id}/preview${cartRevision ? "?cartRevision=" + cartRevision : ""}`);
  return (
    <div className="page-content">
      <AlbumDesigner
        id={id}
        replacePhoto={query.photo}
        cartRevision={cartRevision}
      />
    </div>
  );
}
