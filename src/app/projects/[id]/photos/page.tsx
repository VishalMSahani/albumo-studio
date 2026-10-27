import { notFound } from "next/navigation";
import { PhotoCollection } from "@/features/collection/PhotoCollection";
export const metadata = { title: "Collect your moments" };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ auto?: string }>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  return (
    <div className="page-content">
      <PhotoCollection id={id} automatic={(await searchParams).auto === "1"} />
    </div>
  );
}
