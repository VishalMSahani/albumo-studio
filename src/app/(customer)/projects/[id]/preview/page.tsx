import { notFound } from "next/navigation";
import { SavedBookPreview } from "@/features/design/SavedBookPreview";
import type { DesignData } from "@/features/design/document";
import { studioServerRead } from "@/lib/studio-server";

export const metadata = { title: "Preview your album" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cartRevision?: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const query = await searchParams;
  const revision = Number(query.cartRevision);
  const cartRevision =
    /^[1-9]\d*$/.test(String(query.cartRevision)) && revision <= 2147483647
      ? revision : undefined;
  const initial = await studioServerRead<DesignData>(`render-preview/${id}`);
  return (
    <div className="page-content">
      <SavedBookPreview id={id} cartRevision={cartRevision}
        initial={initial ? { user: initial.user, design: initial.data } : undefined} />
    </div>
  );
}
